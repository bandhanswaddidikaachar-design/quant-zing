import {Trans, useLingui} from '@lingui/react/macro'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'

import {type CommonNavigatorParams} from '#/lib/routes/types'
import {usePreferencesQuery} from '#/state/queries/preferences'
import {useProfileQuery} from '#/state/queries/profile'
import {useSession} from '#/state/session'
import * as SettingsList from '#/screens/Settings/components/SettingsList'
import {atoms as a, useTheme} from '#/alf'
import {At_Stroke2_Corner2_Rounded as AtIcon} from '#/components/icons/At'
import {BirthdayCake_Stroke2_Corner2_Rounded as BirthdayCakeIcon} from '#/components/icons/BirthdayCake'
import {Calendar_Stroke2_Corner0_Rounded as CalendarIcon} from '#/components/icons/Calendar'
import {Envelope_Stroke2_Corner2_Rounded as EnvelopeIcon} from '#/components/icons/Envelope'
import {Person_Stroke2_Corner0_Rounded as PersonIcon} from '#/components/icons/Person'
import {ShieldCheck_Stroke2_Corner0_Rounded as ShieldIcon} from '#/components/icons/Shield'
import * as Layout from '#/components/Layout'
import {Text} from '#/components/Typography'
import {ItemTextWithSubtitle} from './NotificationSettings/components/ItemTextWithSubtitle'

// AppView placeholder for profiles it has not indexed a creation time for.
const UNKNOWN_CREATED_AT = '0001-01-01T00:00:00.000Z'

type Props = NativeStackScreenProps<
  CommonNavigatorParams,
  'AccountInformation'
>
export function AccountInformationScreen({}: Props) {
  const t = useTheme()
  const {t: l, i18n} = useLingui()
  const {currentAccount} = useSession()
  const {data: profile} = useProfileQuery({did: currentAccount?.did})
  const {data: preferences} = usePreferencesQuery()

  const createdAt =
    profile?.createdAt && profile.createdAt !== UNKNOWN_CREATED_AT
      ? i18n.date(new Date(profile.createdAt), {
          dateStyle: 'long',
          timeStyle: 'short',
        })
      : null
  // Birth dates are stored as midnight UTC; format in UTC so the day
  // doesn't shift for users west of Greenwich.
  const birthDate = preferences?.birthDate
    ? i18n.date(preferences.birthDate, {dateStyle: 'long', timeZone: 'UTC'})
    : null

  return (
    <Layout.Screen testID="AccountInformationScreen">
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            <Trans>Account information</Trans>
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        <Layout.Header.Slot />
      </Layout.Header.Outer>
      <Layout.Content>
        <SettingsList.Container>
          <InfoRow
            icon={PersonIcon}
            label={l`Display name`}
            value={profile?.displayName || l`(not set)`}
          />
          <InfoRow
            icon={AtIcon}
            label={l`Username`}
            value={currentAccount ? `@${currentAccount.handle}` : ''}
          />
          <SettingsList.Item>
            <SettingsList.ItemIcon icon={EnvelopeIcon} />
            <InfoLabelValue
              label={l`Email`}
              value={currentAccount?.email || l`(no email)`}
            />
            {currentAccount?.emailConfirmed ? (
              <ShieldIcon
                fill={t.palette.primary_500}
                size="md"
                aria-label={l`Verified`}
              />
            ) : (
              <SettingsList.BadgeText>
                <Trans>Unverified</Trans>
              </SettingsList.BadgeText>
            )}
          </SettingsList.Item>
          <InfoRow
            icon={BirthdayCakeIcon}
            label={l`Birth date`}
            value={birthDate ?? l`(not set)`}
          />
          <InfoRow
            icon={CalendarIcon}
            label={l`Account created`}
            value={createdAt ?? l`Unknown`}
          />
          <SettingsList.Divider />
          <SettingsList.Item>
            <Text
              style={[a.text_sm, a.leading_snug, a.flex_1, t.atoms.text_contrast_medium]}>
              <Trans>
                To change these details, go back to Account. Changing your
                email or password requires a code sent to your email.
              </Trans>
            </Text>
          </SettingsList.Item>
        </SettingsList.Container>
      </Layout.Content>
    </Layout.Screen>
  )
}

function InfoRow({
  icon,
  label,
  value,
}: {
  icon: React.ComponentProps<typeof SettingsList.ItemIcon>['icon']
  label: string
  value: string
}) {
  return (
    <SettingsList.Item>
      <SettingsList.ItemIcon icon={icon} />
      <InfoLabelValue label={label} value={value} />
    </SettingsList.Item>
  )
}

function InfoLabelValue({label, value}: {label: string; value: string}) {
  return <ItemTextWithSubtitle titleText={label} subtitleText={value} />
}
