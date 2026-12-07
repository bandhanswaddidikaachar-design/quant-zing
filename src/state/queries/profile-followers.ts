import {
  type InfiniteData,
  type QueryClient,
  type QueryKey,
  useInfiniteQuery,
} from '@tanstack/react-query'

import {useAppviewClient} from '#/state/session'
import {useAnalytics} from '#/analytics'
import {app} from '#/lexicons'

const DEFAULT_SORT = 'latest'
const PAGE_SIZE = 30
type RQPageParam = string | undefined

const RQKEY_ROOT = 'profile-followers'
export const RQKEY = (
  did: string,
  sort: 'latest' | 'top' = DEFAULT_SORT,
  filter?: 'verified',
) => [RQKEY_ROOT, did, sort, ...(filter ? [filter] : [])]

export function useProfileFollowersQuery(
  did?: string,
  {
    sort,
    filter,
  }: {
    sort?: 'latest' | 'top'
    /** QuantZing PDS extension: only followers with a verified badge. */
    filter?: 'verified'
  } = {},
) {
  const ax = useAnalytics()
  const isSortEnabled = ax.features.enabled(ax.features.FollowSortEnable)
  const client = useAppviewClient()

  const sortParam = isSortEnabled ? sort || DEFAULT_SORT : undefined

  return useInfiniteQuery<
    app.bsky.graph.getFollowers.$OutputBody,
    Error,
    InfiniteData<app.bsky.graph.getFollowers.$OutputBody>,
    QueryKey,
    RQPageParam
  >({
    queryKey: RQKEY(did || '', sortParam, filter),
    async queryFn({pageParam}: {pageParam: RQPageParam}) {
      /*
       * The vendored lexicon does not declare `sort` or `filter`, so they are
       * spread in only when set and the whole params object is asserted. lex
       * forwards undeclared params verbatim but rejects an undeclared key whose
       * value is `undefined`, hence the conditional spreads.
       */
      return await client.call(app.bsky.graph.getFollowers, {
        actor: did || '',
        limit: PAGE_SIZE,
        cursor: pageParam,
        ...(sortParam ? {sort: sortParam} : {}),
        ...(filter ? {filter} : {}),
      } as app.bsky.graph.getFollowers.$Params)
    },
    initialPageParam: undefined,
    getNextPageParam: lastPage => lastPage.cursor,
    enabled: !!did,
  })
}

export function* findAllProfilesInQueryData(
  queryClient: QueryClient,
  did: string,
): Generator<app.bsky.actor.defs.ProfileView, void> {
  const queryDatas = queryClient.getQueriesData<
    InfiniteData<app.bsky.graph.getFollowers.$OutputBody>
  >({
    queryKey: [RQKEY_ROOT],
  })
  for (const [_queryKey, queryData] of queryDatas) {
    if (!queryData?.pages) {
      continue
    }
    for (const page of queryData?.pages) {
      for (const follower of page.followers) {
        if (follower.did === did) {
          yield follower
        }
      }
    }
  }
}
