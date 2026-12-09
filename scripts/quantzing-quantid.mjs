// Quant ID (QuantMail) OpenID Connect ID-token verification.
//
// QuantZing is a public OIDC client: sign-in happens in a system browser and
// the app forwards the resulting `id_token` here. This module verifies that
// token the way an RP must - discovery, JWKS, ES256 signature, iss/aud/exp,
// nonce and `email_verified` - and returns the trusted claims an account is
// built from. It is intentionally dependency-free (node:crypto only) so the
// SMOKE tests can exercise it without the rest of the PDS.
//
// Security posture:
//  - Only ES256 (P-256) is accepted; the algorithm from the token header is
//    never trusted to select a verifier.
//  - Keys are resolved from the issuer's JWKS, never from the token.
//  - The configured issuer must match both the token and the discovery
//    document, which pins the trust root.
//  - `iat` is required and tokens older than QUANTID_MAX_TOKEN_AGE_SECONDS are
//    rejected.
//  - This module only checks that the token's nonce equals the nonce the
//    caller expects. It does NOT prevent replay on its own. Replay protection
//    lives in the PDS hook: the nonce comes from a server-issued, single-use
//    login transaction that is consumed on exchange, and each exchanged token
//    is recorded in a replay cache until it expires.

import crypto from 'node:crypto'

export const DEFAULT_QUANTID_ISSUER = 'https://id.quantmail.in/oidc'
export const DEFAULT_QUANTID_CLIENT_ID = 'quantzing'
export const QUANTID_SCOPES = ['openid', 'offline_access', 'email', 'profile']
export const QUANTID_RESOURCE = 'https://zing.quantmail.in'
export const QUANTID_RESOURCE_SCOPES = ['zing.post', 'zing.read']

// Tolerated clock skew, in seconds, when evaluating `exp`/`iat`.
export const QUANTID_CLOCK_LEEWAY_SECONDS = 60
// Maximum age of an ID token (now - iat) accepted for a login exchange.
export const QUANTID_MAX_TOKEN_AGE_SECONDS = 10 * 60

const DISCOVERY_TTL_MS = 5 * 60 * 1000
const JWKS_TTL_MS = 5 * 60 * 1000
const FETCH_TIMEOUT_MS = 8000

export class QuantIdTokenError extends Error {
  /**
   * @param {string} code short machine code, e.g. 'invalid_signature'
   * @param {string} message human readable, safe to log
   * @param {number} [status] HTTP status the endpoint should answer with
   */
  constructor(code, message, status = 401) {
    super(message)
    this.name = 'QuantIdTokenError'
    this.code = code
    this.status = status
  }
}

export function normalizeIssuer(raw) {
  return String(raw || '')
    .trim()
    .replace(/\/+$/, '')
}

function requireHttpUrl(raw, label) {
  let url
  try {
    url = new URL(String(raw))
  } catch {
    throw new QuantIdTokenError(
      'invalid_issuer',
      `${label} is not a valid URL`,
      500,
    )
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new QuantIdTokenError(
      'invalid_issuer',
      `${label} must be http(s)`,
      500,
    )
  }
  return url.toString()
}

/**
 * Decode a compact JWS without validating it. Only used to read the header
 * (to pick the key) and the claims (to check iss/aud/exp/nonce); the signature
 * is verified separately against a JWKS key.
 *
 * @param {string} token
 * @returns {{header: Record<string, any>, payload: Record<string, any>, signingInput: string, signature: Buffer} | null}
 */
export function decodeJwt(token) {
  if (typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [headerB64, payloadB64, sigB64] = parts
  if (!headerB64 || !payloadB64 || !sigB64) return null
  try {
    const header = JSON.parse(
      Buffer.from(headerB64, 'base64url').toString('utf8'),
    )
    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    )
    if (!header || typeof header !== 'object') return null
    if (!payload || typeof payload !== 'object') return null
    const signature = Buffer.from(sigB64, 'base64url')
    return {
      header,
      payload,
      signingInput: `${headerB64}.${payloadB64}`,
      signature,
    }
  } catch {
    return null
  }
}

function constantTimeEquals(a, b) {
  const left = Buffer.from(String(a ?? ''), 'utf8')
  const right = Buffer.from(String(b ?? ''), 'utf8')
  if (left.length !== right.length) return false
  return crypto.timingSafeEqual(left, right)
}

function audienceIncludes(aud, clientId) {
  if (Array.isArray(aud)) return aud.includes(clientId)
  return aud === clientId
}

function pickSigningKey(jwks, kid) {
  const keys = Array.isArray(jwks?.keys) ? jwks.keys : []
  const usable = keys.filter(key => {
    if (!key || typeof key !== 'object') return false
    if (key.kty !== 'EC') return false
    if (key.crv !== 'P-256') return false
    if (key.alg && key.alg !== 'ES256') return false
    if (key.use && key.use !== 'sig') return false
    if (Array.isArray(key.key_ops) && !key.key_ops.includes('verify')) {
      return false
    }
    return typeof key.x === 'string' && typeof key.y === 'string'
  })
  if (kid) {
    return usable.find(key => key.kid === kid) || null
  }
  return usable.length === 1 ? usable[0] : null
}

async function fetchJson(fetchImpl, url, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: {accept: 'application/json'},
      signal: controller.signal,
    })
    if (!response || !response.ok) {
      throw new Error(`HTTP ${response ? response.status : 'no response'}`)
    }
    return await response.json()
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Build an ID-token verifier bound to one issuer/client pair.
 *
 * @param {object} [options]
 * @param {string} [options.issuer] OIDC issuer URL (defaults to Quant ID)
 * @param {string} [options.clientId] expected `aud`
 * @param {typeof fetch} [options.fetchImpl]
 * @param {() => number} [options.now] current time in seconds
 * @param {boolean} [options.requireNonce]
 */
export function createQuantIdVerifier(options = {}) {
  const issuer = normalizeIssuer(options.issuer || DEFAULT_QUANTID_ISSUER)
  const clientId = String(options.clientId || DEFAULT_QUANTID_CLIENT_ID)
  const fetchImpl = options.fetchImpl || globalThis.fetch
  const now = options.now || (() => Date.now() / 1000)
  const requireNonce = options.requireNonce !== false
  const maxTokenAgeSeconds =
    Number(options.maxTokenAgeSeconds) > 0
      ? Number(options.maxTokenAgeSeconds)
      : QUANTID_MAX_TOKEN_AGE_SECONDS

  if (typeof fetchImpl !== 'function') {
    throw new Error('QuantId verifier requires a fetch implementation')
  }

  let discoveryCache = null
  let discoveryCacheAt = 0
  let discoveryInflight = null
  let jwksCache = null
  let jwksCacheAt = 0
  let jwksInflight = null

  async function loadDiscovery() {
    const url = `${issuer}/.well-known/openid-configuration`
    const doc = await fetchJson(fetchImpl, url)
    const discoveryIssuer = normalizeIssuer(doc?.issuer)
    if (discoveryIssuer !== issuer) {
      throw new QuantIdTokenError(
        'issuer_mismatch',
        'Discovery document issuer does not match the configured issuer',
        502,
      )
    }
    if (!doc?.jwks_uri) {
      throw new QuantIdTokenError(
        'invalid_discovery',
        'Discovery document has no jwks_uri',
        502,
      )
    }
    requireHttpUrl(doc.jwks_uri, 'jwks_uri')
    return {
      issuer: discoveryIssuer,
      jwksUri: String(doc.jwks_uri),
      authorizationEndpoint: doc.authorization_endpoint || null,
      tokenEndpoint: doc.token_endpoint || null,
    }
  }

  async function getDiscovery() {
    const nowMs = Date.now()
    if (discoveryCache && nowMs - discoveryCacheAt < DISCOVERY_TTL_MS) {
      return discoveryCache
    }
    if (!discoveryInflight) {
      discoveryInflight = loadDiscovery()
        .then(doc => {
          discoveryCache = doc
          discoveryCacheAt = Date.now()
          return doc
        })
        .finally(() => {
          discoveryInflight = null
        })
    }
    return discoveryInflight
  }

  async function getJwks() {
    const nowMs = Date.now()
    if (jwksCache && nowMs - jwksCacheAt < JWKS_TTL_MS) {
      return jwksCache
    }
    if (!jwksInflight) {
      jwksInflight = (async () => {
        const discovery = await getDiscovery()
        const jwks = await fetchJson(fetchImpl, discovery.jwksUri)
        if (!jwks || !Array.isArray(jwks.keys)) {
          throw new QuantIdTokenError(
            'invalid_jwks',
            'JWKS document has no keys',
            502,
          )
        }
        jwksCache = jwks
        jwksCacheAt = Date.now()
        return jwks
      })().finally(() => {
        jwksInflight = null
      })
    }
    return jwksInflight
  }

  /**
   * Verify an ID token and return its trusted claims.
   *
   * @param {string} idToken
   * @param {{nonce?: string}} [expect]
   * @returns {Promise<{sub: string, email: string | undefined, emailVerified: boolean, name: string | undefined, preferredUsername: string | undefined, issuer: string, audience: string, claims: Record<string, any>}>}
   */
  async function verifyIdToken(idToken, expect = {}) {
    const decoded = decodeJwt(idToken)
    if (!decoded) {
      throw new QuantIdTokenError('invalid_token', 'Malformed ID token', 400)
    }
    const {header, payload, signingInput, signature} = decoded

    if (header.alg !== 'ES256') {
      throw new QuantIdTokenError(
        'unsupported_alg',
        'Only ES256 ID tokens are accepted',
      )
    }

    // Resolve the trust root first: discovery pins the issuer, then the JWKS
    // that can actually vouch for the signature.
    const discovery = await getDiscovery()

    // Verify the signature before reading any claim, so unauthenticated
    // payload content never drives a decision or a distinct error code.
    const jwk = pickSigningKey(await getJwks(), header.kid)
    if (!jwk) {
      throw new QuantIdTokenError(
        'unknown_key',
        'No matching ES256 signing key in the issuer JWKS',
      )
    }

    let signingKey
    try {
      // Pass only the standard JWK members: some platforms reject the extra
      // metadata (kid/use/alg/key_ops) that the JWKS carries for selection.
      signingKey = crypto.createPublicKey({
        key: {kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y},
        format: 'jwk',
      })
    } catch {
      throw new QuantIdTokenError(
        'invalid_key',
        'Issuer signing key could not be imported',
        502,
      )
    }

    const valid = crypto.verify(
      'sha256',
      Buffer.from(signingInput, 'utf8'),
      {key: signingKey, dsaEncoding: 'ieee-p1363'},
      signature,
    )
    if (!valid) {
      throw new QuantIdTokenError(
        'invalid_signature',
        'ID token signature is invalid',
      )
    }

    const tokenIssuer = normalizeIssuer(payload.iss)
    if (!tokenIssuer || tokenIssuer !== issuer) {
      throw new QuantIdTokenError('invalid_issuer', 'Unexpected token issuer')
    }
    if (tokenIssuer !== discovery.issuer) {
      throw new QuantIdTokenError('invalid_issuer', 'Unexpected token issuer')
    }

    if (!audienceIncludes(payload.aud, clientId)) {
      throw new QuantIdTokenError(
        'invalid_audience',
        'Token was not issued for this client',
      )
    }
    // Multi-audience tokens must identify this client as the authorized party.
    if (Array.isArray(payload.aud) && payload.azp && payload.azp !== clientId) {
      throw new QuantIdTokenError(
        'invalid_authorized_party',
        'Token authorized party is not this client',
      )
    }

    const nowSec = now()
    if (typeof payload.exp !== 'number') {
      throw new QuantIdTokenError('invalid_token', 'Token has no expiry', 400)
    }
    if (payload.exp <= nowSec - QUANTID_CLOCK_LEEWAY_SECONDS) {
      throw new QuantIdTokenError('token_expired', 'Token has expired')
    }
    if (
      typeof payload.iat !== 'number' ||
      !Number.isFinite(payload.iat)
    ) {
      throw new QuantIdTokenError('iat_required', 'Token has no issued-at time')
    }
    if (payload.iat > nowSec + QUANTID_CLOCK_LEEWAY_SECONDS) {
      throw new QuantIdTokenError('invalid_issued_at', 'Token is not yet valid')
    }
    if (
      nowSec - payload.iat >
      maxTokenAgeSeconds + QUANTID_CLOCK_LEEWAY_SECONDS
    ) {
      throw new QuantIdTokenError('token_too_old', 'Token is too old')
    }

    const expectedNonce = expect.nonce
    if (requireNonce) {
      if (!expectedNonce) {
        throw new QuantIdTokenError(
          'nonce_required',
          'A nonce is required for this sign-in',
          400,
        )
      }
      if (!payload.nonce || !constantTimeEquals(payload.nonce, expectedNonce)) {
        throw new QuantIdTokenError(
          'nonce_mismatch',
          'Token nonce does not match this sign-in',
        )
      }
    } else if (expectedNonce && !constantTimeEquals(payload.nonce, expectedNonce)) {
      throw new QuantIdTokenError(
        'nonce_mismatch',
        'Token nonce does not match this sign-in',
      )
    }

    if (payload.email_verified !== true) {
      throw new QuantIdTokenError(
        'email_unverified',
        'The QuantMail email address is not verified',
      )
    }

    if (typeof payload.sub !== 'string' || !payload.sub) {
      throw new QuantIdTokenError('missing_subject', 'Token has no subject', 400)
    }

    return {
      sub: payload.sub,
      email:
        typeof payload.email === 'string' && payload.email.includes('@')
          ? payload.email.toLowerCase()
          : undefined,
      emailVerified: true,
      name: typeof payload.name === 'string' ? payload.name : undefined,
      preferredUsername:
        typeof payload.preferred_username === 'string'
          ? payload.preferred_username
          : undefined,
      issuer: tokenIssuer,
      audience: clientId,
      claims: payload,
    }
  }

  return {
    issuer,
    clientId,
    verifyIdToken,
    getDiscovery,
    getJwks,
    reset() {
      discoveryCache = null
      discoveryCacheAt = 0
      discoveryInflight = null
      jwksCache = null
      jwksCacheAt = 0
      jwksInflight = null
    },
  }
}

/**
 * Suggester for a QuantZing handle from ID-token claims. The result is only a
 * candidate; the caller must still resolve collisions against the store.
 */
export function handleLabelFromClaims(claims) {
  const candidates = [
    claims?.preferred_username,
    claims?.preferredUsername,
    typeof claims?.email === 'string' ? claims.email.split('@')[0] : undefined,
    claims?.name,
  ]
  for (const candidate of candidates) {
    const label = sanitizeHandleLabel(candidate)
    if (label) return label
  }
  return 'quantmail'
}

export function sanitizeHandleLabel(raw) {
  return String(raw || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/g, '')
}
