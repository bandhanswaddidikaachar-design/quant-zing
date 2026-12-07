import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {type Shadow} from '#/state/cache/types'
import {useSession} from '#/state/session'
import {atoms as a, useBreakpoints, useTheme, web} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'

type PostViewLike = Shadow<app.bsky.feed.defs.PostView>

export function PostAnalyticsDialog({
  control,
  post,
}: {
  control: Dialog.DialogControlProps
  post: PostViewLike
}) {
  const {t: l} = useLingui()
  return (
    <Dialog.Outer control={control}>
      <Dialog.Handle />
      <Dialog.ScrollableInner
        label={l`Post analytics`}
        style={[web({maxWidth: 440})]}>
        <Inner control={control} post={post} />
        <Dialog.Close />
      </Dialog.ScrollableInner>
    </Dialog.Outer>
  )
}

function Inner({
  control,
  post,
}: {
  control: Dialog.DialogControlProps
  post: PostViewLike
}) {
  const t = useTheme()
  const {t: l, i18n} = useLingui()
  const {currentAccount} = useSession()
  const {gtPhone} = useBreakpoints()
  const isAuthor = currentAccount?.did === post.author.did

  const views = post.viewCount ?? 0
  const likes = post.likeCount ?? 0
  const reposts = post.repostCount ?? 0
  const replies = post.replyCount ?? 0
  const quotes = post.quoteCount ?? 0
  const bookmarks = post.bookmarkCount ?? 0
  const engagements = likes + reposts + replies + quotes + bookmarks
  const engagementRate = views > 0 ? (engagements / views) * 100 : null

  const fmt = (n: number) => i18n.number(n)

  const metrics: {key: string; label: string; value: string}[] = [
    {key: 'views', label: l`Impressions`, value: fmt(views)},
    {key: 'engagements', label: l`Engagements`, value: fmt(engagements)},
    {
      key: 'rate',
      label: l`Engagement rate`,
      value:
        engagementRate === null
          ? '—'
          : `${i18n.number(engagementRate, {maximumFractionDigits: 1})}%`,
    },
    {key: 'likes', label: l`Likes`, value: fmt(likes)},
    {key: 'reposts', label: l`Reposts`, value: fmt(reposts)},
    {key: 'replies', label: l`Replies`, value: fmt(replies)},
    {key: 'quotes', label: l`Quotes`, value: fmt(quotes)},
    {key: 'bookmarks', label: l`Bookmarks`, value: fmt(bookmarks)},
  ]

  return (
    <View testID="postAnalyticsDialog">
      <Text style={[a.text_2xl, a.font_bold, a.leading_tight]}>
        {isAuthor ? <Trans>Post analytics</Trans> : <Trans>Views</Trans>}
      </Text>

      {isAuthor ? (
        <>
          <View
            style={[a.flex_row, a.flex_wrap, a.pt_lg, {marginHorizontal: -6}]}>
            {metrics.map(m => (
              <View
                key={m.key}
                testID={`postAnalytics-${m.key}`}
                style={[{width: gtPhone ? '33.333%' : '50%', padding: 6}]}>
                <View
                  style={[
                    a.rounded_md,
                    a.p_md,
                    a.border,
                    t.atoms.border_contrast_low,
                  ]}>
                  <Text
                    style={[a.text_sm, t.atoms.text_contrast_medium]}
                    numberOfLines={1}>
                    {m.label}
                  </Text>
                  <Text style={[a.text_xl, a.font_bold, a.pt_xs]}>
                    {m.value}
                  </Text>
                </View>
              </View>
            ))}
          </View>
          <Text
            style={[
              a.text_sm,
              a.pt_md,
              a.leading_snug,
              t.atoms.text_contrast_medium,
            ]}>
            <Trans>
              Impressions count unique viewers who saw this post. Engagements
              are likes, reposts, replies, quotes and bookmarks.
            </Trans>
          </Text>
        </>
      ) : (
        <>
          <Text style={[a.text_3xl, a.font_bold, a.pt_md]}>{fmt(views)}</Text>
          <Text style={[a.text_md, a.pt_sm, a.leading_snug]}>
            <Trans>
              Times this post was seen. Only the author can see the full
              analytics for this post.
            </Trans>
          </Text>
        </>
      )}

      <View style={[a.pt_lg]}>
        <Button
          label={l`Dismiss`}
          size="large"
          variant="solid"
          color="secondary"
          onPress={() => control.close()}>
          <ButtonText>
            <Trans>Dismiss</Trans>
          </ButtonText>
        </Button>
      </View>
    </View>
  )
}
