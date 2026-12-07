import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query'

import {
  listQuantZingAccountSessions,
  type QuantZingApiError,
  revokeOtherQuantZingAccountSessions,
  revokeQuantZingAccountSession,
} from '#/lib/quantos/client'
import {STALE} from '#/state/queries'
import {useSession, useSessionApi} from '#/state/session'

const RQKEY_ROOT = 'account-sessions'
export const RQKEY = (did?: string) => [RQKEY_ROOT, did]

export function isSessionsApiError(
  error: unknown,
  code: string,
): error is QuantZingApiError {
  return (error as QuantZingApiError | undefined)?.code === code
}

export function useAccountSessionsQuery() {
  const {currentAccount} = useSession()
  const did = currentAccount?.did
  const accessJwt = currentAccount?.accessJwt
  return useQuery({
    enabled: !!did && !!accessJwt,
    staleTime: STALE.SECONDS.THIRTY,
    queryKey: RQKEY(did),
    queryFn: async () => {
      if (!accessJwt) throw new Error('Not signed in')
      return listQuantZingAccountSessions(accessJwt)
    },
  })
}

/**
 * Runs a revoke call with the current access token. Tokens minted before
 * sessions existed carry no session id, so the server answers 409
 * SessionUpgradeRequired; one refresh mints a session-bound token and the
 * call is retried once with it.
 */
function useRevokeRunner() {
  const {currentAccount} = useSession()
  const {refreshSession} = useSessionApi()
  return async <T>(run: (accessJwt: string) => Promise<T>): Promise<T> => {
    const accessJwt = currentAccount?.accessJwt
    if (!accessJwt) throw new Error('Not signed in')
    try {
      return await run(accessJwt)
    } catch (error) {
      if (!isSessionsApiError(error, 'SessionUpgradeRequired')) throw error
      const refreshed = await refreshSession()
      if (!refreshed?.accessJwt) throw error
      return run(refreshed.accessJwt)
    }
  }
}

export function useRevokeAccountSessionMutation() {
  const queryClient = useQueryClient()
  const runRevoke = useRevokeRunner()
  return useMutation<void, Error, {id: string; password: string}>({
    mutationFn: params =>
      runRevoke(accessJwt => revokeQuantZingAccountSession(params, accessJwt)),
    onSettled() {
      void queryClient.invalidateQueries({queryKey: [RQKEY_ROOT]})
    },
  })
}

export function useRevokeOtherAccountSessionsMutation() {
  const queryClient = useQueryClient()
  const runRevoke = useRevokeRunner()
  return useMutation<{revoked: number}, Error, {password: string}>({
    mutationFn: params =>
      runRevoke(accessJwt =>
        revokeOtherQuantZingAccountSessions(params, accessJwt),
      ),
    onSettled() {
      void queryClient.invalidateQueries({queryKey: [RQKEY_ROOT]})
    },
  })
}
