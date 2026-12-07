import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {makeProfileLink} from '#/lib/routes/links'
import {useSession} from '#/state/session'
import {atoms as a, useTheme} from '#/alf'
import {Link} from '#/components/Link'
import {Text} from '#/components/Typography'

export type FollowTab = 'followers' | 'follows' | 'known-followers'

/**
 * X-style tab strip shown under the header of the followers / following /
 * followers-you-know screens, so users can switch lists without going back to
 * the profile. "Followers you know" only applies to other people's profiles.
 */
export function FollowTabs({
  profile,
  active,
}: {
  profile: {did: string; handle: string}
  active: FollowTab
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const {currentAccount} = useSession()
  const isMe = currentAccount?.did === profile.did

  const tabs: {key: FollowTab; label: string}[] = []
  if (!isMe && currentAccount) {
    tabs.push({key: 'known-followers', label: l`Followers you know`})
  }
  tabs.push({key: 'followers', label: l`Followers`})
  tabs.push({key: 'follows', label: l`Following`})

  return (
    <View
      accessibilityRole="tablist"
      style={[a.flex_row, a.border_b, t.atoms.border_contrast_low]}>
      {tabs.map(tab => {
        const selected = tab.key === active
        return (
          <Link
            key={tab.key}
            testID={`followTab-${tab.key}`}
            to={makeProfileLink(profile, tab.key)}
            action="replace"
            label={tab.label}
            accessibilityState={{selected}}
            style={[a.flex_1, a.justify_center, a.align_center]}>
            {({hovered, pressed}) => (
              <View
                style={[
                  a.w_full,
                  a.align_center,
                  {paddingTop: 12},
                  (hovered || pressed) && t.atoms.bg_contrast_25,
                ]}>
                <Text
                  numberOfLines={1}
                  style={[
                    a.text_md,
                    selected
                      ? [a.font_semi_bold, t.atoms.text]
                      : t.atoms.text_contrast_medium,
                    {paddingBottom: 10},
                  ]}>
                  {tab.label}
                </Text>
                <View
                  style={[
                    {
                      height: 4,
                      minWidth: 56,
                      borderRadius: 2,
                      backgroundColor: selected
                        ? t.palette.primary_500
                        : 'transparent',
                    },
                  ]}
                />
              </View>
            )}
          </Link>
        )
      })}
    </View>
  )
}
