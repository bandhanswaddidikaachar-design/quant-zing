import {useEffect} from 'react'
import {View} from 'react-native'
import {StackActions, useNavigation} from '@react-navigation/native'

import {completeQuantIdWebRedirect} from '#/lib/quantid'
import {getTabNavigationAction} from '#/lib/routes/navigation'
import {type NavigationProp} from '#/lib/routes/types'
import {atoms as a} from '#/alf'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'

/**
 * Landing page for the QuantMail redirect (`/auth/quantid`). On web it runs
 * inside the sign-in popup and hands the redirect back to the opener, which
 * closes the popup. With no sign-in in progress (opened directly, or on
 * native where the auth session already consumed the redirect) it leaves.
 */
export function QuantIdCallbackScreen() {
  const navigation = useNavigation<NavigationProp>()

  useEffect(() => {
    const leave = () => {
      if (navigation.canGoBack()) {
        navigation.goBack()
        return
      }
      navigation.dispatch(getTabNavigationAction('Home'))
      navigation.dispatch(StackActions.popToTop())
    }
    const result = completeQuantIdWebRedirect()
    if (result.type !== 'success') {
      leave()
      return
    }
    // The opener closes this popup; leave if it has not after a moment.
    const timer = setTimeout(leave, 3000)
    return () => clearTimeout(timer)
  }, [navigation])

  return (
    <Layout.Screen testID="quantIdCallbackView">
      <View style={[a.flex_1, a.align_center, a.justify_center]}>
        <Loader size="xl" />
      </View>
    </Layout.Screen>
  )
}
