import {useState} from 'react'
import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'

import {useGetTimeAgo} from '#/lib/hooks/useTimeAgo'
import {type QuantZingAccountSession} from '#/lib/quantos/client'
import {type CommonNavigatorParams} from '#/lib/routes/types'
import {cleanError} from '#/lib/strings/errors'
import {
  isSessionsApiError,
  useAccountSessionsQuery,
  useRevokeAccountSessionMutation,
  useRevokeOtherAccountSessionsMutation,
} from '#/state/queries/account-sessions'
import {ErrorMessage} from '#/view/com/util/error/ErrorMessage'
import {ErrorScreen} from '#/view/com/util/error/ErrorScreen'
import {atoms as a, useTheme, web} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {PasswordField} from '#/components/forms/PasswordField'
import * as TextField from '#/components/forms/TextField'
import {ArrowOutOfBox_Stroke2_Corner0_Rounded as LogOutIcon} from '#/components/icons/Arrow'
import {Globe_Stroke2_Corner0_Rounded as GlobeIcon} from '#/components/icons/Globe'
import {Phone_Stroke2_Corner0_Rounded as PhoneIcon} from '#/components/icons/Phone'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import * as SettingsList from './components/SettingsList'
import {ItemTextWithSubtitle} from './NotificationSettings/components/ItemTextWithSubtitle'

type Target = {kind: 'one'; session: QuantZingAccountSession} | {kind: 'others'}

type Props = NativeStackScreenProps<CommonNavigatorParams, 'Sessions'>
export function SessionsScreen({}: Props) {
  const {t: l} = useLingui()
  const {data, error, isPending, refetch} = useAccountSessionsQuery()
  const confirmControl = Dialog.useDialogControl()
  const [target, setTarget] = useState<Target | null>(null)

  const sessions = data?.sessions ?? []
  const current = sessions.find(s => s.current)
  const others = sessions.filter(s => !s.current)
  // Legacy tokens without a session row can still revoke: the mutation
  // upgrades the session once and retries.
  const canManage = !!data && (data.canRevoke || !data.callerHasSession)

  const confirm = (next: Target) => {
    setTarget(next)
    confirmControl.open()
  }

  return (
    <Layout.Screen testID="SessionsScreen">
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            <Trans>Sessions</Trans>
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        <Layout.Header.Slot />
      </Layout.Header.Outer>
      <Layout.Content>
        {error ? (
          <ErrorScreen
            title={l`Oops!`}
            message={l`There was an issue loading your sessions`}
            details={cleanError(error)}
            onPressTryAgain={() => void refetch()}
          />
        ) : isPending ? (
          <View style={[a.flex_1, a.justify_center, a.align_center, a.py_4xl]}>
            <Loader size="xl" />
          </View>
        ) : (
          <SettingsList.Container>
            <SettingsList.Item>
              <Text style={[a.text_sm, a.leading_snug, a.flex_1]}>
                <Trans>
                  These are the devices and browsers signed in to your account.
                  Log out of any session you don’t recognize.
                </Trans>
              </Text>
            </SettingsList.Item>

            {current && (
              <>
                <SectionTitle title={l`Current session`} />
                <SessionRow session={current} />
              </>
            )}

            {data && !canManage && (
              <SettingsList.Item>
                <Admonition type="info" style={[a.flex_1]}>
                  <Trans>
                    You signed in with an app password. Sign in with your
                    account password to log out of other sessions.
                  </Trans>
                </Admonition>
              </SettingsList.Item>
            )}

            {others.length > 0 && (
              <>
                <SettingsList.Divider />
                <SectionTitle title={l`Other sessions`} />
                {others.map(session => (
                  <SessionRow
                    key={session.id}
                    session={session}
                    onLogOut={
                      canManage
                        ? () => confirm({kind: 'one', session})
                        : undefined
                    }
                  />
                ))}
                {canManage && (
                  <>
                    <SettingsList.Divider />
                    <SettingsList.PressableItem
                      label={l`Log out of all other sessions`}
                      onPress={() => confirm({kind: 'others'})}
                      destructive>
                      <SettingsList.ItemIcon icon={LogOutIcon} />
                      <SettingsList.ItemText>
                        <Trans>Log out of all other sessions</Trans>
                      </SettingsList.ItemText>
                    </SettingsList.PressableItem>
                  </>
                )}
              </>
            )}

            {data && others.length === 0 && (
              <SettingsList.Item>
                <Text style={[a.text_sm, a.leading_snug, a.flex_1]}>
                  <Trans>You aren’t signed in anywhere else.</Trans>
                </Text>
              </SettingsList.Item>
            )}
          </SettingsList.Container>
        )}
      </Layout.Content>
      <ConfirmRevokeDialog control={confirmControl} target={target} />
    </Layout.Screen>
  )
}

function SectionTitle({title}: {title: string}) {
  const t = useTheme()
  return (
    <SettingsList.Item>
      <Text
        style={[a.text_md, a.font_semi_bold, t.atoms.text_contrast_high]}
        role="heading">
        {title}
      </Text>
    </SettingsList.Item>
  )
}

function isMobileDevice(label: string) {
  return /iPhone|iPad|Android|iOS|QuantZing app/.test(label)
}

function SessionRow({
  session,
  onLogOut,
}: {
  session: QuantZingAccountSession
  onLogOut?: () => void
}) {
  const {t: l} = useLingui()
  const getTimeAgo = useGetTimeAgo()
  const icon = isMobileDevice(session.deviceLabel) ? PhoneIcon : GlobeIcon
  const lastActive = session.current
    ? l`Active now`
    : l`Active ${getTimeAgo(session.lastUsedAt, Date.now())} ago`
  const details = [session.ipPrefix, lastActive].filter(Boolean).join(' · ')
  const title = session.appPassword
    ? l`${session.deviceLabel} (app password: ${session.appPassword})`
    : session.deviceLabel

  const text = (
    <ItemTextWithSubtitle titleText={title} subtitleText={details} />
  )

  // Native follows the mobile pattern (tap the row, confirm in a sheet);
  // web keeps an explicit inline action like a desktop settings page.
  if (onLogOut && !IS_WEB) {
    return (
      <SettingsList.PressableItem
        label={l`Log out of ${session.deviceLabel}`}
        accessibilityHint={l`Opens a confirmation to end this session`}
        onPress={onLogOut}>
        <SettingsList.ItemIcon icon={icon} />
        {text}
        <SettingsList.Chevron />
      </SettingsList.PressableItem>
    )
  }

  return (
    <SettingsList.Item>
      <SettingsList.ItemIcon icon={icon} />
      {text}
      {onLogOut && (
        <Button
          label={l`Log out of ${session.deviceLabel}`}
          size="small"
          color="negative_subtle"
          onPress={onLogOut}>
          <ButtonText>
            <Trans>Log out</Trans>
          </ButtonText>
        </Button>
      )}
    </SettingsList.Item>
  )
}

function ConfirmRevokeDialog({
  control,
  target,
}: {
  control: Dialog.DialogControlProps
  target: Target | null
}) {
  return (
    <Dialog.Outer control={control}>
      <Dialog.Handle />
      {target && <ConfirmRevokeInner target={target} />}
    </Dialog.Outer>
  )
}

function ConfirmRevokeInner({target}: {target: Target}) {
  const {t: l} = useLingui()
  const control = Dialog.useDialogContext()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const revokeOne = useRevokeAccountSessionMutation()
  const revokeOthers = useRevokeOtherAccountSessionsMutation()
  const isPending = revokeOne.isPending || revokeOthers.isPending

  const title =
    target.kind === 'one'
      ? l`Log out of ${target.session.deviceLabel}?`
      : l`Log out of all other sessions?`

  const describeError = (e: unknown) => {
    if (isSessionsApiError(e, 'InvalidPassword')) return l`Incorrect password.`
    if (isSessionsApiError(e, 'RateLimitExceeded')) {
      return l`Too many attempts. Please try again later.`
    }
    if (isSessionsApiError(e, 'Forbidden')) {
      return l`Sign in with your account password to log out of other sessions.`
    }
    return cleanError(e)
  }

  const onConfirm = async () => {
    if (!password) {
      setError(l`Enter your password to continue.`)
      return
    }
    setError('')
    try {
      if (target.kind === 'one') {
        await revokeOne.mutateAsync({id: target.session.id, password})
        control.close(() => Toast.show(l`Session logged out`, {type: 'success'}))
      } else {
        const {revoked} = await revokeOthers.mutateAsync({password})
        control.close(() =>
          Toast.show(
            revoked > 0
              ? l`Logged out of all other sessions`
              : l`No other sessions to log out of`,
            {type: 'success'},
          ),
        )
      }
    } catch (e) {
      if (isSessionsApiError(e, 'NotFound')) {
        control.close(() =>
          Toast.show(l`That session has already ended`, {type: 'info'}),
        )
        return
      }
      setError(describeError(e))
    }
  }

  return (
    <Dialog.ScrollableInner label={title} style={web({maxWidth: 400})}>
      <View style={[a.gap_xl]}>
        <View style={[a.gap_sm]}>
          <Text style={[a.font_bold, a.text_2xl]}>{title}</Text>
          <Text style={[a.text_md, a.leading_snug]}>
            {target.kind === 'one' ? (
              <Trans>
                That device will be signed out and will need your password to
                sign in again.
              </Trans>
            ) : (
              <Trans>
                Every other device and browser will be signed out. This one
                stays signed in.
              </Trans>
            )}
          </Text>
          {error ? (
            <View style={[a.rounded_sm, a.overflow_hidden]}>
              <ErrorMessage message={error} />
            </View>
          ) : null}
        </View>
        <View>
          <TextField.LabelText>
            <Trans>Confirm your password</Trans>
          </TextField.LabelText>
          <PasswordField
            label={l`Password`}
            placeholder={l`Password`}
            value={password}
            onChangeText={setPassword}
            autoComplete="current-password"
            returnKeyType="done"
            onSubmitEditing={() => void onConfirm()}
            isInvalid={!!error}
          />
        </View>
        <View style={[a.gap_sm]}>
          <Button
            label={l`Log out`}
            color="negative"
            size="large"
            disabled={isPending}
            onPress={() => void onConfirm()}>
            <ButtonText>
              <Trans>Log out</Trans>
            </ButtonText>
            {isPending && <ButtonIcon icon={Loader} />}
          </Button>
          <Button
            label={l`Cancel`}
            color="secondary"
            size="large"
            disabled={isPending}
            onPress={() => control.close()}>
            <ButtonText>
              <Trans>Cancel</Trans>
            </ButtonText>
          </Button>
        </View>
      </View>
      <Dialog.Close />
    </Dialog.ScrollableInner>
  )
}
