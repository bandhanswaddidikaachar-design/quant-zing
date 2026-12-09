import {useCallback, useEffect, useEffectEvent, useRef, useState} from 'react'
import {Pressable, View} from 'react-native'
import {
  useKeyboardHandler,
  useReanimatedKeyboardAnimation,
} from 'react-native-keyboard-controller'
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
} from 'react-native-reanimated'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import {scheduleOnRN} from 'react-native-worklets'
import {GlassContainer} from 'expo-glass-effect'
import {Image} from 'expo-image'
import {LinearGradient} from 'expo-linear-gradient'
import {type $Typed} from '@atproto/lex'
import {ScrollEdgeEffect} from '@bsky.app/expo-scroll-edge-effect'
import {useLingui} from '@lingui/react/macro'
import {type RouteProp, useNavigation, useRoute} from '@react-navigation/native'
import {countGraphemes} from 'unicode-segmenter/grapheme'

import {uploadBlob} from '#/lib/api/upload-blob'
import {
  HITSLOP_10,
  IMAGE_SIZE_CONFIG_POSTS,
  MAX_DM_GRAPHEME_LENGTH,
} from '#/lib/constants'
import {PressableScale} from '#/lib/custom-animations/PressableScale'
import {useHaptics} from '#/lib/haptics'
import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {openPicker} from '#/lib/media/picker'
import {
  type CommonNavigatorParams,
  type NavigationProp,
} from '#/lib/routes/types'
import {isBskyChatInviteUrl, isBskyPostUrl} from '#/lib/strings/url-helpers'
import {logger} from '#/logger'
import {useEmail} from '#/state/email-verification'
import {compressImage, createComposerImage} from '#/state/gallery'
import {
  useMessageDraft,
  useSaveMessageDraft,
} from '#/state/messages/message-drafts'
import {usePdsClient} from '#/state/session'
import {SelectGifBtn} from '#/view/com/composer/photos/SelectGifBtn'
import {atoms as a, native, platform, tokens, useTheme, utils} from '#/alf'
import {Button, ButtonIcon} from '#/components/Button'
import {Composer, useComposerInternalApiRef} from '#/components/Composer'
import {useMessageReplies} from '#/components/dms/MessageReplies'
import * as EmojiPicker from '#/components/EmojiPicker'
import {GlassView} from '#/components/GlassView'
import {EmojiArc_Stroke2_Corner0_Rounded as EmojiSmileIcon} from '#/components/icons/Emoji'
import {Image_Stroke2_Corner2_Rounded as ImageIcon} from '#/components/icons/Image'
import {PaperPlaneVertical_Filled_Stroke2_Corner1_Rounded as PaperPlaneIcon} from '#/components/icons/PaperPlane'
import {TimesLarge_Stroke2_Corner0_Rounded as XIcon} from '#/components/icons/Times'
import {Loader} from '#/components/Loader'
import * as Toast from '#/components/Toast'
import {IS_ANDROID, IS_IOS, IS_LIQUID_GLASS, IS_NATIVE, IS_WEB} from '#/env'
import {type Gif} from '#/features/gifPicker/types'
import {type app, type chat} from '#/lexicons'
import {getMessageComposerHorizontalPadding} from './messageComposerLayout'
import {
  type MessageEmbedState,
  type MessageImagesAttachment,
} from './MessageInputEmbed'

const MIN_HEIGHT = 40
const PHOTO_PREVIEW_SIZE = 80

/** A picked photo, already compressed, waiting to be uploaded on send. */
type PendingPhoto = {
  path: string
  width: number
  height: number
  mime: string
}

export function MessageComposer({
  textInputId,
  onSendMessage,
  messageEmbed,
  setEmbed,
  children,
  loading = false,
}: {
  textInputId?: string
  onSendMessage: (
    message: string,
    embed?: MessageEmbedState,
    replyTo?: $Typed<chat.bsky.convo.defs.MessageView>,
    images?: MessageImagesAttachment,
  ) => void
  messageEmbed: MessageEmbedState | undefined
  setEmbed: (embedUrl: string | undefined) => void
  children?: React.ReactNode
  loading?: boolean
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const haptics = useHaptics()
  const {needsEmailVerification} = useEmail()
  const pdsClient = usePdsClient()
  const [photo, setPhoto] = useState<PendingPhoto | undefined>(undefined)
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false)
  const editable = !needsEmailVerification && !loading && !isUploadingPhoto
  const {getDraft, clearDraft} = useMessageDraft()
  const composerInternalApiRef = useComposerInternalApiRef()
  const {replyTo, clearReply} = useMessageReplies()

  const [text, setText] = useState(getDraft)
  useSaveMessageDraft(text)

  const route =
    useRoute<RouteProp<CommonNavigatorParams, 'MessagesConversation'>>()
  const navigation =
    useNavigation<
      NavigationProp<CommonNavigatorParams, 'MessagesConversation'>
    >()
  const pendingText = route.params.text

  /*
   * Stages navigation-provided text (e.g. a shared URL) in the input once,
   * appended to any existing draft. The input is uncontrolled, so it's
   * replaced through the imperative API rather than by changing `text`.
   * Reads the latest draft through an effect event so typing doesn't re-run
   * the effect below.
   */
  const stagePendingText = useEffectEvent((pending: string) => {
    const composerApi = composerInternalApiRef.current
    if (!composerApi) return
    const nextText = text ? `${text}\n${pending}` : pending
    composerApi.clear()
    composerApi.insert(nextText)
    setText(nextText)
    navigation.setParams({text: undefined})
  })

  /*
   * Waits for `editable` so the text isn't consumed while the chat is still
   * loading or email verification blocks input.
   */
  useEffect(() => {
    if (pendingText && editable) {
      stagePendingText(pendingText)
    }
  }, [pendingText, editable])

  useEffect(() => {
    if (!replyTo) return
    composerInternalApiRef.current?.input?.focus()
  }, [replyTo, composerInternalApiRef])

  // On web, focus the input once the conversation is ready. The composer also
  // mounts during the loading state (when it isn't editable), so a mount-time
  // autoFocus would fire too early to land focus.
  useEffect(() => {
    if (IS_WEB && editable) {
      composerInternalApiRef.current?.input?.focus()
    }
  }, [editable, composerInternalApiRef])

  // Android interactive dismiss sometimes doesn't blur the input
  const blur = useNonReactiveCallback(() => {
    composerInternalApiRef.current?.input?.blur()
  })

  useKeyboardHandler({
    onEnd: evt => {
      'worklet'
      if (IS_ANDROID && evt.progress === 0) {
        scheduleOnRN(blur)
      }
    },
  })

  const submitDisabled =
    !editable || (!messageEmbed && !photo && text.trim().length === 0)

  /*
   * Guards against a second `onSubmit` firing (a fast double-tap, or a
   * native double-dispatch of onPress) before React has re-rendered with
   * the cleared input. `submitDisabled`/`text` are state, so they lag a
   * frame behind the synchronous `.clear()` call below - a ref is needed
   * to block re-entry within that window. It also stays set while a photo
   * uploads.
   */
  const isSubmittingRef = useRef(false)

  const onSubmit = (
    message: string,
    embed: MessageEmbedState | undefined,
    replyTo: chat.bsky.convo.defs.MessageView | null,
  ) => {
    if (!editable) return
    if (!embed && !photo && message.trim() === '') return
    if (isSubmittingRef.current) return
    const graphemeCount = countGraphemes(message)
    if (graphemeCount > MAX_DM_GRAPHEME_LENGTH) {
      Toast.show(
        l`Message is too long (${graphemeCount}/${MAX_DM_GRAPHEME_LENGTH})`,
        {type: 'error'},
      )
      return
    }

    isSubmittingRef.current = true
    if (photo) {
      // A message carries one embed; an attached photo replaces any link card.
      void submitWithPhoto(message, replyTo, photo)
    } else {
      finishSubmit(message, embed, replyTo, undefined)
    }
  }

  /**
   * Uploads the photo first so a failed upload keeps the text and photo in
   * the composer for a retry, instead of sending a message without it.
   */
  const submitWithPhoto = async (
    message: string,
    replyTo: chat.bsky.convo.defs.MessageView | null,
    pending: PendingPhoto,
  ) => {
    setIsUploadingPhoto(true)
    let images: MessageImagesAttachment
    try {
      images = await uploadPhoto(pending)
    } catch (error) {
      logger.error('Failed to upload DM photo', {error})
      Toast.show(l`Couldn't upload the photo. Please try again.`, {
        type: 'error',
      })
      isSubmittingRef.current = false
      return
    } finally {
      setIsUploadingPhoto(false)
    }
    setPhoto(undefined)
    finishSubmit(message, undefined, replyTo, images)
  }

  const uploadPhoto = async (
    pending: PendingPhoto,
  ): Promise<MessageImagesAttachment> => {
    const {blob} = await uploadBlob(pdsClient, pending.path, pending.mime)
    const width = Math.round(pending.width)
    const height = Math.round(pending.height)
    const aspectRatio = width > 0 && height > 0 ? {width, height} : undefined
    // The optimistic view shows the local file until the server copy loads.
    const localUri = pending.path as app.bsky.embed.images.ViewImage['thumb']
    return {
      embed: {
        $type: 'app.bsky.embed.images',
        images: [{image: blob, alt: '', aspectRatio}],
      },
      view: {
        $type: 'app.bsky.embed.images#view',
        images: [
          {
            thumb: localUri,
            fullsize: localUri,
            alt: '',
            aspectRatio,
          },
        ],
      },
    }
  }

  const finishSubmit = (
    message: string,
    embed: MessageEmbedState | undefined,
    replyTo: chat.bsky.convo.defs.MessageView | null,
    images: MessageImagesAttachment | undefined,
  ) => {
    isSubmittingRef.current = true
    clearDraft()
    haptics.confirm()
    setEmbed(undefined)
    clearReply()
    composerInternalApiRef.current?.clear()

    if (IS_WEB) {
      composerInternalApiRef.current?.input?.focus()
    }

    // defer send by a frame so that the textinput resizes before we send the message
    requestAnimationFrame(() => {
      isSubmittingRef.current = false
      onSendMessage(
        message,
        embed,
        replyTo
          ? {
              ...replyTo,
              $type: 'chat.bsky.convo.defs#messageView',
            }
          : undefined,
        images,
      )
    })
  }

  const isFlushingAutocorrectSuggestion = useRef(false)
  const onPressAttachPhoto = useCallback(async () => {
    // A send (and its photo upload) is in flight: replacing the photo now
    // would be dropped by `setPhoto(undefined)` once the upload finishes.
    if (isSubmittingRef.current) return
    let picked: Awaited<ReturnType<typeof openPicker>>[number] | undefined
    try {
      const res = await openPicker({
        mediaTypes: ['images'],
        selectionLimit: 1,
      })
      picked = res?.[0]
    } catch (error) {
      logger.error('Failed to open DM photo picker', {error})
      return
    }
    if (!picked?.path) return
    if (isSubmittingRef.current) return

    try {
      const image = await createComposerImage(picked)
      const compressed = await compressImage(image, IMAGE_SIZE_CONFIG_POSTS)
      setPhoto({
        path: compressed.path,
        width: compressed.width,
        height: compressed.height,
        mime: compressed.mime,
      })
      // The photo is the message's embed, so drop any staged link card.
      setEmbed(undefined)
    } catch (error) {
      logger.error('Failed to prepare DM photo', {error})
      Toast.show(l`Couldn't attach the photo`, {type: 'error'})
    }
  }, [l, setEmbed])

  const onSelectGif = useCallback(
    (gif: Gif) => {
      const gifUrl = gif.media_formats?.gif?.url
      if (gifUrl) {
        composerInternalApiRef.current?.insert(gifUrl)
        setText(prev => (prev ? `${prev} ${gifUrl}` : gifUrl))
      }
    },
    [composerInternalApiRef],
  )
  const handleSubmit = () => {
    if (IS_IOS) {
      // HACKFIX: If there's a pending autocomplete suggestion, iOS will prioritize
      // accepting the suggestion over any imperative `.clear()` action on the textinput.
      // This means we'll send the message with the typo while the corrected text remains
      // in the composer's textinput.
      //
      // In MessageInput, the previous iteration, we simply sent it, and if another text change
      // event came in, we'd clear it again. However, it's nicer UX to actually accept the suggestion.
      //
      // Thus the solution:
      // 1. Set a ref indicating we're flushing the autocorrect suggestion
      // 2. Watch for incoming onChange events. If something comes in, it's almost certainly the corrected text,
      // so send that
      // 3. Meanwhile, race that against a simple timeout. If the timeout fires first, send the original text.
      //
      // Hopefully, it's delaying the send by no more than a couple frames -sfn
      isFlushingAutocorrectSuggestion.current = true
      setTimeout(() => {
        if (isFlushingAutocorrectSuggestion.current) {
          isFlushingAutocorrectSuggestion.current = false
          onSubmit(text, messageEmbed, replyTo)
        }
      }, 20)
    } else {
      onSubmit(text, messageEmbed, replyTo)
    }
  }

  const handleChange = (nextText: string) => {
    if (IS_IOS && isFlushingAutocorrectSuggestion.current) {
      isFlushingAutocorrectSuggestion.current = false
      onSubmit(nextText, messageEmbed, replyTo)
    } else {
      setText(nextText)
    }
  }

  return (
    <ComposerContainer>
      <View
        collapsable={false}
        ref={native(
          (node: React.ComponentRef<typeof View>) =>
            void composerInternalApiRef.current?.setAutocompleteAnchor(node),
        )}>
        <GlassContainer
          style={[a.w_full, a.flex_row, a.gap_xs, a.align_end]}
          spacing={tokens.space.sm}>
          <View
            style={[
              a.flex_row,
              a.align_center,
              a.gap_2xs,
              {marginBottom: 2},
            ]}>
            <Button
              label={l`Attach photo`}
              accessibilityHint=""
              size="small"
              variant="ghost"
              color="secondary"
              shape="round"
              disabled={isUploadingPhoto}
              onPress={() => void onPressAttachPhoto()}>
              <ButtonIcon icon={ImageIcon} size="md" />
            </Button>
            <SelectGifBtn onSelectGif={onSelectGif} />
          </View>
          <GlassView
            isInteractive
            glassEffectStyle="regular"
            style={[a.flex_1, a.rounded_xl, {minHeight: MIN_HEIGHT}]}
            tintColor={t.palette.contrast_50}
            fallbackStyle={[t.atoms.bg_contrast_50]}>
            {children}
            {photo ? (
              <PhotoPreview
                photo={photo}
                uploading={isUploadingPhoto}
                onRemove={() => setPhoto(undefined)}
              />
            ) : null}
            <View style={[a.flex_1]}>
              {IS_WEB && !loading ? (
                <EmojiPicker.Root
                  onEmojiSelect={emoji =>
                    composerInternalApiRef.current?.insert(emoji.native)
                  }
                  nextFocusRef={() =>
                    composerInternalApiRef.current?.input
                      ?.element as unknown as
                      {focus: () => void} | null | undefined
                  }>
                  <EmojiPicker.Trigger label={l`Open emoji picker`}>
                    {({props, state, control}) => (
                      <Pressable
                        {...props}
                        style={[
                          a.overflow_hidden,
                          a.absolute,
                          a.rounded_full,
                          a.align_center,
                          a.justify_center,
                          a.z_30,
                          {
                            height: 20,
                            width: 20,
                            top: 10,
                            right: 10,
                          },
                        ]}>
                        <EmojiSmileIcon
                          size="md"
                          style={
                            state.hovered ||
                            state.focused ||
                            state.pressed ||
                            control.isOpen
                              ? {color: t.palette.primary_500}
                              : t.atoms.text_contrast_high
                          }
                        />
                      </Pressable>
                    )}
                  </EmojiPicker.Trigger>
                  <EmojiPicker.Picker />
                </EmojiPicker.Root>
              ) : null}

              <Composer
                nativeID={textInputId}
                label={l`Message input field`}
                placeholder={
                  loading
                    ? l({message: 'Loading chat…', context: 'placeholder'})
                    : l({message: 'Message', context: 'description'})
                }
                autocompletePlacement="top-start"
                internalApiRef={composerInternalApiRef}
                defaultValue={text}
                editable={editable}
                maxRows={12}
                outerStyle={[a.flex_1]}
                contentTextStyle={[a.text_md, a.leading_snug]}
                contentPaddingStyle={{
                  paddingLeft: 16,
                  paddingTop: 10,
                  paddingBottom: 10,
                  paddingRight: 16 + platform({web: 20, default: 0}),
                }}
                onChange={handleChange}
                onFacetCommitted={facet => {
                  // An attached photo is the message's embed.
                  if (photo) return
                  if (
                    facet.type === 'url' &&
                    (isBskyPostUrl(facet.value) ||
                      isBskyChatInviteUrl(facet.value))
                  ) {
                    setEmbed(facet.value)
                  }
                }}
                onRequestSubmit={req => {
                  if (req.platform === 'web' && req.shiftKey) return
                  req.nativeEvent.preventDefault()
                  handleSubmit()
                }}
              />
            </View>
          </GlassView>
          <SubmitButton
            onPress={handleSubmit}
            disabled={submitDisabled}
            loading={loading || isUploadingPhoto}
          />
        </GlassContainer>
      </View>
    </ComposerContainer>
  )
}

function PhotoPreview({
  photo,
  uploading,
  onRemove,
}: {
  photo: PendingPhoto
  uploading: boolean
  onRemove: () => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()

  return (
    <View style={[a.flex_row, a.pt_sm, a.px_sm]}>
      <View
        style={[
          a.rounded_md,
          a.overflow_hidden,
          t.atoms.bg_contrast_100,
          {width: PHOTO_PREVIEW_SIZE, height: PHOTO_PREVIEW_SIZE},
        ]}>
        <Image
          source={{uri: photo.path}}
          style={[a.flex_1]}
          contentFit="cover"
          accessible
          accessibilityIgnoresInvertColors
          accessibilityLabel={l`Attached photo`}
          accessibilityHint=""
        />
        {uploading ? (
          <View
            style={[
              a.absolute,
              a.inset_0,
              a.align_center,
              a.justify_center,
              {backgroundColor: utils.alpha(t.palette.black, 0.4)},
            ]}>
            <Loader size="md" fill={t.palette.white} />
          </View>
        ) : (
          <Button
            label={l`Remove photo`}
            accessibilityHint=""
            size="tiny"
            variant="solid"
            color="secondary"
            shape="round"
            onPress={onRemove}
            hitSlop={HITSLOP_10}
            style={[a.absolute, {top: 4, right: 4}]}>
            <ButtonIcon icon={XIcon} size="xs" />
          </Button>
        )}
      </View>
    </View>
  )
}

function SubmitButton({
  onPress,
  disabled,
  loading,
}: {
  onPress: () => void
  disabled: boolean
  loading: boolean
}) {
  const {t: l} = useLingui()
  const t = useTheme()

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={l`Send message`}
      accessibilityHint=""
      hitSlop={HITSLOP_10}
      targetScale={0.95}
      style={[
        a.rounded_full,
        a.align_center,
        a.justify_center,
        {height: MIN_HEIGHT, width: MIN_HEIGHT},
      ]}
      onPress={onPress}
      disabled={disabled}>
      <GlassView
        pointerEvents="none"
        glassEffectStyle="regular"
        style={[a.absolute, a.inset_0, a.rounded_full]}
        tintColor={disabled ? t.palette.contrast_100 : t.palette.primary_500}
        fallbackStyle={{
          backgroundColor: disabled
            ? t.palette.contrast_100
            : t.palette.primary_500,
        }}
      />
      {loading ? (
        <Loader size="md" fill={t.palette.white} style={[a.mb_2xs]} />
      ) : (
        <PaperPlaneIcon
          size="md"
          fill={t.palette.white}
          style={[a.relative, a.z_10, a.mb_2xs]}
        />
      )}
    </PressableScale>
  )
}

function ComposerContainer({children}: {children: React.ReactNode}) {
  const {bottom: bottomInset} = useSafeAreaInsets()
  const {progress} = useReanimatedKeyboardAnimation()
  const t = useTheme()
  const horizontalPadding = getMessageComposerHorizontalPadding(bottomInset)

  const animatedContainerStyle = useAnimatedStyle(() => ({
    paddingHorizontal: interpolate(progress.get(), [0, 1], horizontalPadding, {
      extrapolateRight: Extrapolation.CLAMP,
      extrapolateLeft: Extrapolation.CLAMP,
    }),
  }))

  if (IS_LIQUID_GLASS) {
    return (
      <ScrollEdgeEffect edge="bottom" effect="soft">
        <Animated.View style={[a.w_full, animatedContainerStyle, a.pb_lg]}>
          {children}
        </Animated.View>
      </ScrollEdgeEffect>
    )
  } else {
    return (
      <>
        <LinearGradient
          style={platform({
            native: [a.pt_sm, a.px_lg, , a.pb_lg, a.w_full],
            web: [
              a.pt_xs,
              a.pl_lg,
              {paddingBottom: tokens.space.lg + bottomInset},
              // prevent overlap with the scrollbar, which looks ugly
              a.pr_sm, // sm + sm = lg
              {width: `calc(100% - ${tokens.space.sm}px)` as '100%'},
            ],
          })}
          key={t.name} // android does not update when you change the colors. sigh.
          start={[0.5, 0]}
          end={[0.5, 1]}
          colors={[
            utils.alpha(t.atoms.bg.backgroundColor, 0),
            utils.alpha(t.atoms.bg.backgroundColor, 0.8),
            t.atoms.bg.backgroundColor,
          ]}>
          {children}
        </LinearGradient>
        {/* covers the gap between the keyboard and the input during keyboard animation */}
        {IS_NATIVE && (
          <View
            style={[
              t.atoms.bg,
              a.absolute,
              a.left_0,
              a.right_0,
              {top: '100%', height: bottomInset + 1, marginTop: -1},
            ]}
          />
        )}
      </>
    )
  }
}
