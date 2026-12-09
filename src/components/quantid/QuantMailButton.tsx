import {Platform, Pressable, View} from 'react-native'

import {atoms as a, useTheme} from '#/alf'
import {Envelope_Stroke2_Corner0_Rounded as EnvelopeIcon} from '#/components/icons/Envelope'
import {Text} from '#/components/Typography'

/**
 * "Continue with QuantMail" provider button.
 *
 * Sizing follows each platform's idiom:
 *  - iOS: full-width provider button, 50pt tall, 12pt radius, icon left
 *    (Medium / DoorDash / Grubhub / Klook sign-in screens).
 *  - Android: Material 3 filled tonal button, >=48dp touch target, 20dp
 *    radius, ripple feedback.
 *  - Web: full-width outline button, 44px tall (Cursor / Perplexity style).
 *
 * Colours come from the app's theme tokens so light and dark modes track the
 * rest of QuantZing.
 */
export function QuantMailButton({
  onPress,
  loading = false,
  disabled = false,
  label = 'Continue with QuantMail',
  testID = 'quantMailButton',
}: {
  onPress: () => void
  loading?: boolean
  disabled?: boolean
  label?: string
  testID?: string
}) {
  const t = useTheme()
  const isLight = t.scheme === 'light'
  const isDisabled = disabled || loading

  const size = Platform.select({
    ios: {height: 50, borderRadius: 12},
    android: {minHeight: 48, borderRadius: 20, paddingHorizontal: 16},
    web: {height: 44, borderRadius: 10, paddingHorizontal: 16},
    default: {minHeight: 48, borderRadius: 12, paddingHorizontal: 16},
  })

  const surface = Platform.select({
    ios: [t.atoms.bg_contrast_25],
    android: [{backgroundColor: t.palette.primary_50}],
    web: [{backgroundColor: 'transparent'}],
    default: [t.atoms.bg_contrast_25],
  })

  const border = Platform.select({
    ios: [t.atoms.border_contrast_low, {borderWidth: 1}],
    android: [],
    web: [t.atoms.border_contrast_low, {borderWidth: 1}],
    default: [t.atoms.border_contrast_low, {borderWidth: 1}],
  })

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Sign in with your QuantMail account"
      accessibilityState={{disabled: isDisabled, busy: loading}}
      disabled={isDisabled}
      onPress={onPress}
      android_ripple={{
        color: isLight ? 'rgba(29,155,240,0.12)' : 'rgba(29,155,240,0.24)',
        borderless: false,
      }}
      style={({pressed}) => [
        a.w_full,
        a.flex_row,
        a.align_center,
        a.justify_center,
        {overflow: 'hidden'},
        size,
        surface,
        border,
        pressed && Platform.OS !== 'web' ? {opacity: 0.85} : null,
        Platform.OS === 'web' && pressed
          ? [{backgroundColor: t.palette.primary_50}]
          : null,
        isDisabled ? {opacity: 0.5} : null,
      ]}>
      <View
        style={[
          a.flex_row,
          a.align_center,
          a.justify_center,
          {gap: 10},
        ]}>
        <EnvelopeIcon size="md" fill={t.palette.primary_500} />
        <Text style={[a.text_md, a.font_semi_bold, t.atoms.text]}>
          {loading ? 'Connecting to QuantMail…' : label}
        </Text>
      </View>
    </Pressable>
  )
}

/** "or" rule that separates the provider button from the email/password form. */
export function QuantMailDivider() {
  const t = useTheme()
  return (
    <View style={[a.flex_row, a.align_center, a.my_md, {gap: 12}]}>
      <View
        style={[a.flex_1, {height: 1, backgroundColor: t.palette.contrast_100}]}
      />
      <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>or</Text>
      <View
        style={[a.flex_1, {height: 1, backgroundColor: t.palette.contrast_100}]}
      />
    </View>
  )
}
