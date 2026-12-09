import {Platform} from 'react-native'

/**
 * Quant ID (QuantMail) OpenID Connect configuration.
 *
 * Values come from the Expo environment (inlined at build time) and mirror the
 * `extra.quantid` block in `app.config.js`. The web redirect origin is taken
 * from config/runtime, never hardcoded.
 */

// `process.env` is untyped under the web TS program; narrow it once so the
// EXPO_PUBLIC_* reads are typed rather than `any`.
const ENV = (process.env ?? {}) as Record<string, string | undefined>

function readString(value: string | undefined, fallback: string): string {
  const trimmed = (value ?? '').trim()
  return trimmed || fallback
}

export const QUANTID_ISSUER = readString(
  ENV.EXPO_PUBLIC_QUANTID_ISSUER,
  'https://id.quantmail.in/oidc',
).replace(/\/+$/, '')

export const QUANTID_CLIENT_ID = readString(
  ENV.EXPO_PUBLIC_QUANTID_CLIENT_ID,
  'quantzing',
)

export const QUANTID_SCOPES = ['openid', 'offline_access', 'email', 'profile']

/** Optional resource indicator (RFC 8707) for QuantZing's own API surface. */
export const QUANTID_RESOURCE = 'https://zing.quantmail.in'
export const QUANTID_RESOURCE_SCOPES = ['zing.post', 'zing.read']

/** Path of the native custom-scheme redirect. */
export const QUANTID_NATIVE_REDIRECT_PATH = 'auth/quantid'
export const QUANTID_NATIVE_REDIRECT_URI = 'quantzing://auth/quantid'

/** PDS endpoint the app posts the verified id_token to. */
export const QUANTID_PDS_PATH = '/api/quantzing/auth/quantid'
export const QUANTID_PDS_LINK_PATH = '/api/quantzing/auth/quantid/link'
export const QUANTID_PDS_START_PATH = '/api/quantzing/auth/quantid/start'

export const QUANTID_WEB_REDIRECT_PATH = '/auth/quantid'

function resolveWebOrigin(): string {
  const configured = (ENV.EXPO_PUBLIC_QUANTID_WEB_ORIGIN ?? '').trim()
  if (configured) return configured.replace(/\/+$/, '')
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin
  }
  return ''
}

/**
 * The redirect URI registered for this build. Native uses the custom scheme;
 * web uses the app's own origin plus the auth path.
 */
export function getQuantIdRedirectUri(): string {
  if (Platform.OS === 'web') {
    const origin = resolveWebOrigin()
    if (!origin) {
      throw new Error(
        'QuantZing web origin is not configured (EXPO_PUBLIC_QUANTID_WEB_ORIGIN)',
      )
    }
    return `${origin}${QUANTID_WEB_REDIRECT_PATH}`
  }
  return QUANTID_NATIVE_REDIRECT_URI
}

export function getQuantIdDiscoveryUrl(): string {
  return `${QUANTID_ISSUER}/.well-known/openid-configuration`
}
