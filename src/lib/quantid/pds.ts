import {QUANTZING_SERVICE} from '#/lib/constants'
import {
  QUANTID_PDS_LINK_PATH,
  QUANTID_PDS_PATH,
  QUANTID_PDS_START_PATH,
} from './config'
import {QuantIdError} from './flow'

/** Single-use login transaction issued by the PDS before the browser flow. */
export type QuantIdLoginTransaction = {
  txn: string
  nonce: string
  expiresIn?: number
}

/** Session payload the PDS returns after verifying the ID token. */
export type QuantIdSessionResponse = {
  accessJwt: string
  refreshJwt: string
  handle: string
  did: string
  didDoc?: unknown
  email?: string
  emailConfirmed?: boolean
  emailAuthFactor?: boolean
  active?: boolean
  created?: boolean
  linked?: boolean
}

export type QuantIdLinkResponse = {
  ok: boolean
  linked: boolean
  issuer: string
  sub: string
  email: string | null
}

async function postToPds<T>(
  path: string,
  body: Record<string, unknown>,
  accessJwt?: string,
): Promise<T> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json',
  }
  if (accessJwt) {
    headers.authorization = `Bearer ${accessJwt}`
  }

  let response: Response
  try {
    response = await fetch(`${QUANTZING_SERVICE}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    })
  } catch (err) {
    throw new QuantIdError(
      'network',
      'Could not reach QuantZing to finish QuantMail sign-in. Check your connection.',
      String(err),
    )
  }

  let payload: unknown = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (!response.ok) {
    const errorBody = (payload ?? {}) as {
      error?: string
      message?: string
      code?: string
    }
    throw new QuantIdError(
      'provider',
      errorBody.message || 'QuantZing could not complete QuantMail sign-in.',
      errorBody.code || errorBody.error || `HTTP ${response.status}`,
    )
  }

  if (!payload || typeof payload !== 'object') {
    throw new QuantIdError(
      'invalid_response',
      'QuantZing returned an unreadable response.',
    )
  }

  return payload as T
}

/**
 * Ask the PDS for a single-use login transaction. The returned nonce is sent
 * to Quant ID; the PDS only accepts an id_token carrying it once, together
 * with the matching txn.
 */
export async function startQuantIdLogin(): Promise<QuantIdLoginTransaction> {
  const result = await postToPds<QuantIdLoginTransaction>(
    QUANTID_PDS_START_PATH,
    {},
  )
  if (typeof result.txn !== 'string' || typeof result.nonce !== 'string') {
    throw new QuantIdError(
      'invalid_response',
      'QuantZing returned an unreadable response.',
    )
  }
  return result
}

/**
 * Exchange a verified Quant ID `id_token` for a QuantZing session. The PDS
 * resolves an existing link by `sub`, or creates a fresh account.
 */
export function completeQuantIdLogin({
  idToken,
  nonce,
  txn,
}: {
  idToken: string
  nonce: string
  txn: string
}): Promise<QuantIdSessionResponse> {
  return postToPds<QuantIdSessionResponse>(QUANTID_PDS_PATH, {
    id_token: idToken,
    nonce,
    txn,
  })
}

/** Link a QuantMail identity to the signed-in QuantZing account. */
export function linkQuantId({
  idToken,
  nonce,
  txn,
  accessJwt,
}: {
  idToken: string
  nonce: string
  txn: string
  accessJwt: string
}): Promise<QuantIdLinkResponse> {
  return postToPds<QuantIdLinkResponse>(
    QUANTID_PDS_LINK_PATH,
    {id_token: idToken, nonce, txn},
    accessJwt,
  )
}
