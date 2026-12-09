import {useCallback, useMemo, useState} from 'react'
import {Pressable, StyleSheet, TextInput, View} from 'react-native'
import {useSafeAreaInsets} from 'react-native-safe-area-context'

import {
  TIMELINES_TOPICS,
  usePinnedTopics,
} from '#/state/preferences/snoozed-topics'
import {atoms as a, useTheme, utils, web} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {
  ArrowLeft_Stroke2_Corner0_Rounded as ArrowUpIcon,
  ArrowRight_Stroke2_Corner0_Rounded as ArrowDownIcon,
} from '#/components/icons/Arrow'
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {MagnifyingGlass_Stroke2_Corner0_Rounded as SearchIcon} from '#/components/icons/MagnifyingGlass'
import {Pin_Stroke2_Corner0_Rounded as PinIcon} from '#/components/icons/Pin'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {TimesLarge_Stroke2_Corner0_Rounded as TimesIcon} from '#/components/icons/Times'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'

export function TimelinesModal({
  control,
  onSelectTopicTab,
}: {
  control: Dialog.DialogControlProps
  onSelectTopicTab?: (topicId: string) => void
}) {
  const insets = useSafeAreaInsets()
  const t = useTheme()
  const p = t.palette
  // Theme-dependent colors. In the dark palette these resolve to the original
  // X "Lights Out" values (#000000, #16181C, #2F3336, #EFF3F4, #71767B, #1D9BF0).
  const c = useMemo(
    () => ({
      surface: {backgroundColor: p.contrast_0},
      card: {backgroundColor: p.contrast_25, borderColor: p.contrast_100},
      textPrimary: {color: p.contrast_900},
      textMuted: {color: p.contrast_500},
      accentText: {color: p.primary_500},
      accentTint: {backgroundColor: utils.alpha(p.primary_500, 0.12)},
      divider: {backgroundColor: p.contrast_100},
      // Inverted pill: light-on-dark in dark theme, dark-on-light in light theme.
      doneBtn: {backgroundColor: p.contrast_900},
      doneBtnText: {color: p.contrast_0},
    }),
    [p],
  )
  const {pinnedTopicIds, isPinned, pinTopic, unpinTopic, reorderPinnedTopics} =
    usePinnedTopics()
  const [searchQuery, setSearchQuery] = useState('')
  const [isEditingPinned, setIsEditingPinned] = useState(false)

  const filteredTopics = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    if (!q) return TIMELINES_TOPICS
    return TIMELINES_TOPICS.filter(
      t =>
        t.label.toLowerCase().includes(q) ||
        t.query.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q),
    )
  }, [searchQuery])

  const pinnedTopicsList = useMemo(() => {
    return pinnedTopicIds
      .map(id => TIMELINES_TOPICS.find(t => t.id === id))
      .filter((t): t is (typeof TIMELINES_TOPICS)[number] => Boolean(t))
  }, [pinnedTopicIds])

  const onTogglePin = useCallback(
    (topicId: string, label: string) => {
      if (isPinned(topicId)) {
        unpinTopic(topicId)
        Toast.show(`Unpinned ${label} tab`)
      } else {
        pinTopic(topicId)
        Toast.show(`Pinned ${label} to tabs`)
      }
    },
    [isPinned, pinTopic, unpinTopic],
  )

  const onMoveUp = useCallback(
    (index: number) => {
      if (index <= 0) return
      const next = [...pinnedTopicIds]
      const temp = next[index - 1]
      next[index - 1] = next[index]
      next[index] = temp
      reorderPinnedTopics(next)
    },
    [pinnedTopicIds, reorderPinnedTopics],
  )

  const onMoveDown = useCallback(
    (index: number) => {
      if (index >= pinnedTopicIds.length - 1) return
      const next = [...pinnedTopicIds]
      const temp = next[index + 1]
      next[index + 1] = next[index]
      next[index] = temp
      reorderPinnedTopics(next)
    },
    [pinnedTopicIds, reorderPinnedTopics],
  )

  return (
    <Dialog.Outer control={control} nativeOptions={{preventExpansion: true}}>
      <Dialog.Handle />
      <Dialog.ScrollableInner
        label="Timelines"
        style={[c.surface, web({maxWidth: 540, marginHorizontal: 'auto'})]}
        contentContainerStyle={[
          styles.dialogContent,
          c.surface,
          {paddingBottom: Math.max(insets.bottom, 24) + 16},
        ]}>
        <View style={styles.modalHeader}>
          <View style={a.flex_1}>
            <Text style={[styles.modalTitle, c.textPrimary]}>Timelines</Text>
            <Text style={[styles.modalSubtitle, c.textMuted]}>
              Pinned topics appear as tabs at the top of Home
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            accessibilityHint=""
            onPress={() => control.close()}
            hitSlop={8}
            style={({pressed}) => [
              styles.closeBtn,
              {backgroundColor: p.contrast_25},
              pressed && styles.pressedOpacity,
            ]}>
            <TimesIcon width={18} height={18} style={{color: p.contrast_900}} />
          </Pressable>
        </View>

        {/* Search input */}
        <View style={[styles.searchBar, c.card]}>
          <SearchIcon width={16} height={16} style={{color: p.contrast_500}} />
          <TextInput
            accessibilityRole="search"
            accessibilityLabel="Search topics"
            accessibilityHint=""
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search topics"
            placeholderTextColor={p.contrast_500}
            keyboardAppearance={t.scheme}
            style={[styles.searchInput, c.textPrimary]}
            autoCorrect={false}
            autoCapitalize="none"
          />
          {searchQuery ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              accessibilityHint=""
              onPress={() => setSearchQuery('')}
              hitSlop={6}
              style={styles.clearSearchBtn}>
              <TimesIcon
                width={14}
                height={14}
                style={{color: p.contrast_500}}
              />
            </Pressable>
          ) : null}
        </View>

        {/* Pinned Section */}
        <View style={styles.sectionWrap}>
          <View style={styles.sectionTitleRow}>
            <View style={styles.sectionTitleLeft}>
              <PinIcon width={16} height={16} style={{color: p.primary_500}} />
              <Text style={[styles.sectionHeader, c.textPrimary]}>Pinned</Text>
              {pinnedTopicsList.length > 0 ? (
                <View style={[styles.countBadge, c.card]}>
                  <Text style={[styles.countBadgeText, c.accentText]}>
                    {pinnedTopicsList.length}
                  </Text>
                </View>
              ) : null}
            </View>

            {pinnedTopicsList.length > 0 ? (
              <Button
                label={isEditingPinned ? 'Done' : 'Edit'}
                accessibilityLabel={isEditingPinned ? 'Done editing pinned' : 'Edit pinned tabs'}
                accessibilityHint=""
                size="tiny"
                variant="ghost"
                color="primary"
                onPress={() => setIsEditingPinned(prev => !prev)}>
                <ButtonText style={[styles.editBtnText, c.accentText]}>
                  {isEditingPinned ? 'Done' : 'Edit'}
                </ButtonText>
              </Button>
            ) : null}
          </View>

          {pinnedTopicsList.length === 0 ? (
            <View style={[styles.emptyPinnedCard, c.card]}>
              <Text style={[styles.emptyPinnedTitle, c.textPrimary]}>
                Nothing yet here
              </Text>
              <Text style={[styles.emptyPinnedSubtitle, c.textMuted]}>
                Pin topics from below to see them as tabs next to Following on Home.
              </Text>
            </View>
          ) : (
            <View style={styles.pinnedChipsWrap}>
              {pinnedTopicsList.map((topic, idx) => {
                const IconComponent = topic.icon
                return (
                  <View key={topic.id} style={[styles.pinnedChip, c.card]}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${topic.label} tab`}
                      accessibilityHint=""
                      onPress={() => {
                        if (!isEditingPinned && onSelectTopicTab) {
                          onSelectTopicTab(topic.id)
                          control.close()
                        }
                      }}
                      style={[a.flex_row, a.align_center, {gap: 8}]}>
                      <IconComponent
                        width={14}
                        height={14}
                        style={{color: p.primary_500}}
                      />
                      <Text style={[styles.pinnedChipLabel, c.textPrimary]}>
                        {topic.label}
                      </Text>
                    </Pressable>

                    {isEditingPinned ? (
                      <View style={styles.chipActions}>
                        {idx > 0 ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Move ${topic.label} left`}
                            accessibilityHint=""
                            hitSlop={6}
                            onPress={() => onMoveUp(idx)}
                            style={styles.chipReorderBtn}>
                            <ArrowUpIcon
                              width={12}
                              height={12}
                              style={{color: p.contrast_500}}
                            />
                          </Pressable>
                        ) : null}
                        {idx < pinnedTopicsList.length - 1 ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Move ${topic.label} right`}
                            accessibilityHint=""
                            hitSlop={6}
                            onPress={() => onMoveDown(idx)}
                            style={styles.chipReorderBtn}>
                            <ArrowDownIcon
                              width={12}
                              height={12}
                              style={{color: p.contrast_500}}
                            />
                          </Pressable>
                        ) : null}
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${topic.label} from pinned`}
                          accessibilityHint=""
                          hitSlop={6}
                          onPress={() => onTogglePin(topic.id, topic.label)}
                          style={styles.chipRemoveBtn}>
                          <TimesIcon
                            width={12}
                            height={12}
                            style={{color: p.negative_500}}
                          />
                        </Pressable>
                      </View>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Unpin ${topic.label}`}
                        accessibilityHint=""
                        hitSlop={6}
                        onPress={() => onTogglePin(topic.id, topic.label)}
                        style={styles.chipRemoveBtn}>
                        <TimesIcon
                          width={12}
                          height={12}
                          style={{color: p.contrast_500}}
                        />
                      </Pressable>
                    )}
                  </View>
                )
              })}
            </View>
          )}
        </View>

        <View style={[styles.divider, c.divider]} />

        {/* Topics List */}
        <View style={styles.sectionWrap}>
          <View style={styles.sectionTitleRow}>
            <Text style={[styles.sectionHeader, c.textPrimary]}>Topics</Text>
            <Text style={[styles.sectionHelper, c.textMuted]}>
              Tap + to pin to your timeline tabs
            </Text>
          </View>

          <View style={styles.topicsList}>
            {filteredTopics.map(topic => {
              const pinned = isPinned(topic.id)
              const IconComponent = topic.icon
              return (
                <View key={topic.id} style={[styles.topicRow, c.card]}>
                  <View style={styles.topicRowLeft}>
                    <View style={[styles.topicIconCircle, c.accentTint]}>
                      <IconComponent
                        width={18}
                        height={18}
                        style={{color: p.primary_500}}
                      />
                    </View>
                    <View style={a.flex_1}>
                      <Text style={[styles.topicLabel, c.textPrimary]}>
                        {topic.label}
                      </Text>
                      <Text
                        style={[styles.topicQuery, c.textMuted]}
                        numberOfLines={1}>
                        {topic.query}
                      </Text>
                    </View>
                  </View>

                  <Button
                    label={pinned ? `Unpin ${topic.label}` : `Pin ${topic.label}`}
                    accessibilityLabel={
                      pinned ? `Unpin ${topic.label}` : `Pin ${topic.label}`
                    }
                    accessibilityHint=""
                    size="small"
                    variant={pinned ? 'solid' : 'outline'}
                    color={pinned ? 'primary' : 'secondary'}
                    shape="round"
                    onPress={() => onTogglePin(topic.id, topic.label)}
                    style={styles.pinBtn}>
                    {pinned ? (
                      <CheckIcon
                        width={16}
                        height={16}
                        style={{color: p.white}}
                      />
                    ) : (
                      <PlusIcon
                        width={16}
                        height={16}
                        style={{color: p.contrast_900}}
                      />
                    )}
                  </Button>
                </View>
              )
            })}
          </View>
        </View>

        <View style={[styles.divider, c.divider]} />

        <Button
          label="Done"
          accessibilityLabel="Done"
          accessibilityHint=""
          size="small"
          variant="solid"
          color="primary"
          onPress={() => control.close()}
          style={[styles.doneBtn, c.doneBtn]}>
          <ButtonText style={[styles.doneBtnText, c.doneBtnText]}>
            Done
          </ButtonText>
        </Button>
      </Dialog.ScrollableInner>
    </Dialog.Outer>
  )
}

// Layout only. Theme-dependent colors are applied inline from useTheme().
const styles = StyleSheet.create({
  dialogContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 24,
  },
  modalSubtitle: {
    fontSize: 13,
    marginTop: 2,
    lineHeight: 18,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 9999,
    paddingHorizontal: 14,
    height: 40,
    borderWidth: 1,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  clearSearchBtn: {
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionWrap: {
    gap: 12,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionHeader: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  sectionHelper: {
    fontSize: 12,
  },
  countBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 9999,
    borderWidth: 1,
  },
  countBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  editBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  emptyPinnedCard: {
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    alignItems: 'center',
    gap: 4,
  },
  emptyPinnedTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  emptyPinnedSubtitle: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 16,
  },
  pinnedChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pinnedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 9999,
    paddingVertical: 6,
    paddingLeft: 12,
    paddingRight: 8,
    borderWidth: 1,
    gap: 8,
  },
  pinnedChipLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  chipActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipReorderBtn: {
    padding: 2,
  },
  chipRemoveBtn: {
    padding: 2,
  },
  topicsList: {
    gap: 8,
  },
  topicRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    gap: 12,
  },
  topicRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  topicIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topicLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  topicQuery: {
    fontSize: 12,
    marginTop: 1,
  },
  pinBtn: {
    width: 34,
    height: 34,
    justifyContent: 'center',
    alignItems: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  doneBtn: {
    borderRadius: 9999,
    height: 40,
    justifyContent: 'center',
  },
  doneBtnText: {
    fontWeight: '700',
    fontSize: 14,
  },
  pressedOpacity: {
    opacity: 0.75,
  },
})
