import {Platform} from 'react-native'
import * as Linking from 'expo-linking'
import * as WebBrowser from 'expo-web-browser'
import {jwtDecode} from 'jwt-decode'

import {
  getQuantIdDiscoveryUrl,
  getQuantIdRedirectUri,
  QUANTID_CLIENT_ID,
  QUANTID_ISSUER,
  QUANTID_SCOPES,
} from './config'
import {createPkcePair, createState} from './pkce'

export type QuantIdErrorCode =
  | 'cancelled'
  | 'network'
  | 'provider'
  | 'invalid_response'
  | 'state_mismatch'
  | 'nonce_mismatch'
  | 'invalid_token'
  | 'config'

export class QuantIdError extends Error {
  code: QuantIdErrorCode
  detail?: string

  constructor(code: QuantIdErrorCode, message: string, detail?: string) {
    super(message)
    this.name = 'QuantIdError'
    this.code = code
    this.detail = detail
  }
}

export type QuantIdClaims = {
  iss?: string
  sub?: string
  aud?: string | string[]
  exp?: number
  iat?: number
  nonce?: string
  email?: string
  email_verified?: boolean
  name?: string
  preferred_username?: string
  [key: string]: unknown
}

type QuantIdDiscovery = {
  issuer: string
  authorization_endpoint: string
  token_endpoint: string
  jwks_uri: string
}

let discoveryCache: QuantIdDiscovery | null = null
let discoveryInFlight: Promise<QuantIdDiscovery> | null = null

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 12000,
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, {...init, signal: controller.signal})
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchQuantIdDiscovery(): Promise<QuantIdDiscovery> {
  if (discoveryCache) return discoveryCache
  if (discoveryInFlight) return discoveryInFlight

  discoveryInFlight = (async () => {
    let response: Response
    try {
      response = await fetchWithTimeout(getQuantIdDiscoveryUrl(), {
        method: 'GET',
        headers: {accept: 'application/json'},
      })
    } catch (err) {
      throw new QuantIdError(
        'network',
        'Could not reach Quant ID. Check your connection and try again.',
        String(err),
      )
    }
    if (!response.ok) {
      throw new QuantIdError(
        'provider',
        'Quant ID discovery failed.',
        `HTTP ${response.status}`,
      )
    }
    let doc: Partial<QuantIdDiscovery>
    try {
      doc = (await response.json()) as Partial<QuantIdDiscovery>
    } catch {
      throw new QuantIdError('invalid_response', 'Quant ID discovery is invalid.')
    }
    const issuer = String(doc.issuer || '').replace(/\/+$/, '')
    if (issuer !== QUANTID_ISSUER) {
      throw new QuantIdError(
        'invalid_response',
        'Quant ID discovery issuer does not match configuration.',
      )
    }
    if (
      !doc.authorization_endpoint ||
      !doc.token_endpoint ||
      !doc.jwks_uri
    ) {
      throw new QuantIdError(
        'invalid_response',
        'Quant ID discovery is missing required endpoints.',
      )
    }
    const discovery: QuantIdDiscovery = {
      issuer,
      authorization_endpoint: String(doc.authorization_endpoint),
      token_endpoint: String(doc.token_endpoint),
      jwks_uri: String(doc.jwks_uri),
    }
    discoveryCache = discovery
    return discovery
  })().finally(() => {
    discoveryInFlight = null
  })

  return discoveryInFlight
}

function buildAuthorizeUrl(
  authorizationEndpoint: string,
  params: Record<string, string>,
): string {
  const search = new URLSearchParams(params).toString()
  const separator = authorizationEndpoint.includes('?') ? '&' : '?'
  return `${authorizationEndpoint}${separator}${search}`
}

function readQueryParam(
  query: Record<string, string | string[] | undefined>,
  key: string,
): string | undefined {
  const value = query[key]
  if (Array.isArray(value)) return value[0]
  return value ?? undefined
}

let webRedirectCompleted: WebBrowser.WebBrowserCompleteAuthSessionResult | null =
  null

/**
 * Web only. The QuantMail redirect (`/auth/quantid?code=...`) loads the app
 * inside the popup opened by `openAuthSessionAsync`; this hands the redirect
 * URL back to the opener, which closes the popup and finishes sign-in.
 *
 * It acts only when an auth session is in progress and the current URL
 * matches the stored redirect URI, so it is safe on every page load. A
 * success is cached so the redirect is posted to the opener once.
 */
export function completeQuantIdWebRedirect(): WebBrowser.WebBrowserCompleteAuthSessionResult {
  if (webRedirectCompleted) return webRedirectCompleted
  if (Platform.OS !== 'web') {
    return {type: 'failed', message: 'Not a web build.'}
  }
  let result: WebBrowser.WebBrowserCompleteAuthSessionResult
  try {
    result = WebBrowser.maybeCompleteAuthSession()
  } catch (err) {
    result = {type: 'failed', message: String(err)}
  }
  if (result.type === 'success') webRedirectCompleted = result
  return result
}

// Run at module load, before navigation can rewrite the popup's URL.
completeQuantIdWebRedirect()

export type QuantIdAuthorizationResult = {
  idToken: string
  nonce: string
  claims: QuantIdClaims
}

/**
 * Run the full browser sign-in: PKCE + state, plus the server-issued nonce
 * from the PDS login transaction, then exchange the code for tokens. Only the
 * `id_token` is returned for forwarding to the PDS; the OAuth access/refresh
 * tokens are discarded immediately and never persisted.
 */
export async function runQuantIdAuthSession({
  nonce,
}: {
  nonce: string
}): Promise<QuantIdAuthorizationResult> {
  if (!nonce) {
    throw new QuantIdError('config', 'Quant ID sign-in has no login nonce.')
  }
  const discovery = await fetchQuantIdDiscovery()
  const redirectUri = getQuantIdRedirectUri()
  const {verifier, challenge} = createPkcePair()
  const state = createState()

  const authorizeUrl = buildAuthorizeUrl(discovery.authorization_endpoint, {
    client_id: QUANTID_CLIENT_ID,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: QUANTID_SCOPES.join(' '),
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  })

  let result: WebBrowser.WebBrowserAuthSessionResult
  try {
    result = await WebBrowser.openAuthSessionAsync(authorizeUrl, redirectUri)
  } catch (err) {
    throw new QuantIdError(
      'network',
      'Could not open Quant ID sign-in.',
      String(err),
    )
  }

  if (
    result.type === WebBrowser.WebBrowserResultType.CANCEL ||
    result.type === WebBrowser.WebBrowserResultType.DISMISS
  ) {
    throw new QuantIdError('cancelled', 'QuantMail sign-in was cancelled.')
  }
  if (result.type !== 'success' || !result.url) {
    throw new QuantIdError(
      'invalid_response',
      'Quant ID did not return a result.',
    )
  }

  let query: Record<string, string | string[] | undefined>
  try {
    query = Linking.parse(result.url).queryParams ?? {}
  } catch {
    throw new QuantIdError(
      'invalid_response',
      'Quant ID returned an unreadable redirect.',
    )
  }

  const providerError = readQueryParam(query, 'error')
  if (providerError) {
    throw new QuantIdError(
      'provider',
      readQueryParam(query, 'error_description') ||
        `Quant ID returned ${providerError}.`,
      providerError,
    )
  }

  const returnedState = readQueryParam(query, 'state')
  if (!returnedState || returnedState !== state) {
    throw new QuantIdError(
      'state_mismatch',
      'Quant ID returned an unexpected state. Please try again.',
    )
  }

  const code = readQueryParam(query, 'code')
  if (!code) {
    throw new QuantIdError(
      'invalid_response',
      'Quant ID did not return an authorization code.',
    )
  }

  const tokenParams = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: QUANTID_CLIENT_ID,
    code_verifier: verifier,
  })

  let tokenResponse: Response
  try {
    tokenResponse = await fetchWithTimeout(discovery.token_endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body: tokenParams.toString(),
    })
  } catch (err) {
    throw new QuantIdError(
      'network',
      'Could not reach Quant ID to finish sign-in. Check your connection.',
      String(err),
    )
  }

  let tokenBody: {
    id_token?: string
    access_token?: string
    error?: string
    error_description?: string
  } = {}
  try {
    tokenBody = (await tokenResponse.json()) as typeof tokenBody
  } catch {
    if (!tokenResponse.ok) {
      throw new QuantIdError(
        'provider',
        'Quant ID rejected the sign-in.',
        `HTTP ${tokenResponse.status}`,
      )
    }
  }

  if (!tokenResponse.ok) {
    throw new QuantIdError(
      'provider',
      tokenBody.error_description ||
        'Quant ID rejected the authorization code.',
      tokenBody.error || `HTTP ${tokenResponse.status}`,
    )
  }

  const idToken = tokenBody.id_token
  if (!idToken) {
    throw new QuantIdError(
      'invalid_response',
      'Quant ID did not return an ID token.',
    )
  }

  // Lightweight client-side checks gate the UI; the PDS re-verifies the
  // signature, issuer, audience, expiry and nonce before trusting anything.
  let claims: QuantIdClaims
  try {
    claims = jwtDecode<QuantIdClaims>(idToken)
  } catch {
    throw new QuantIdError('invalid_token', 'Quant ID returned a malformed token.')
  }

  const aud = claims.aud
  const audienceOk = Array.isArray(aud)
    ? aud.includes(QUANTID_CLIENT_ID)
    : aud === QUANTID_CLIENT_ID
  if (!audienceOk) {
    throw new QuantIdError(
      'invalid_token',
      'Quant ID token is not for this app.',
    )
  }
  if (typeof claims.exp === 'number' && claims.exp * 1000 <= Date.now()) {
    throw new QuantIdError('invalid_token', 'Quant ID token has expired.')
  }
  if (!claims.nonce || claims.nonce !== nonce) {
    throw new QuantIdError(
      'nonce_mismatch',
      'Quant ID returned an unexpected nonce. Please try again.',
    )
  }

  return {idToken, nonce, claims}
}
