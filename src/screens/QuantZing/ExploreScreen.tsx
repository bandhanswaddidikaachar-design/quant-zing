import {
  type FlatNavigatorParams,
  type NativeStackScreenProps,
} from '#/lib/routes/types'
import {useSession} from '#/state/session'
import {SearchScreen} from '#/screens/Search'
import {HomeScreen} from '#/features/followingV2/home'

type ExploreProps = NativeStackScreenProps<FlatNavigatorParams, 'Explore'>

export function ExploreScreen(props: ExploreProps) {
  const {hasSession} = useSession()

  if (hasSession) {
    return (
      <SearchScreen
        {...(props as unknown as React.ComponentProps<typeof SearchScreen>)}
      />
    )
  }

  return (
    <HomeScreen
      {...(props as unknown as React.ComponentProps<typeof HomeScreen>)}
      route={{
        ...props.route,
        name: 'Home',
      }}
    />
  )
}
