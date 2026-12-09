import {runQuantIdAuthSession} from './flow'
import {
  completeQuantIdLogin,
  linkQuantId,
  type QuantIdLinkResponse,
  type QuantIdSessionResponse,
  startQuantIdLogin,
} from './pds'

export {
  getQuantIdRedirectUri,
  QUANTID_CLIENT_ID,
  QUANTID_ISSUER,
} from './config'
export type {QuantIdClaims, QuantIdErrorCode} from './flow'
export {completeQuantIdWebRedirect, QuantIdError} from './flow'
export type {QuantIdLinkResponse, QuantIdSessionResponse} from './pds'

/**
 * Sign in to QuantZing with QuantMail (Quant ID). Gets a single-use login
 * transaction from the PDS, runs the browser flow with its nonce, and returns
 * a QuantZing session, creating an account on first use.
 */
export async function signInWithQuantMail(): Promise<QuantIdSessionResponse> {
  const {txn, nonce} = await startQuantIdLogin()
  const {idToken} = await runQuantIdAuthSession({nonce})
  return completeQuantIdLogin({idToken, nonce, txn})
}

/**
 * Link a QuantMail identity to the already signed-in QuantZing account.
 * `accessJwt` is the current account's token.
 */
export async function linkQuantMailToAccount(
  accessJwt: string,
): Promise<QuantIdLinkResponse> {
  const {txn, nonce} = await startQuantIdLogin()
  const {idToken} = await runQuantIdAuthSession({nonce})
  return linkQuantId({idToken, nonce, txn, accessJwt})
}
