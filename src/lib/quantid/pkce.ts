import {uuid} from 'expo-modules-core'
import {sha256} from 'js-sha256'

/**
 * PKCE (RFC 7636) helpers for the Quant ID authorization-code flow.
 *
 * Randomness comes from `expo-modules-core`'s native UUID v4 generator on
 * device and from `crypto.randomUUID()` on web - both CSPRNG-backed - so no
 * extra native dependency is required. SHA-256 uses `js-sha256`, a pure-JS
 * dependency the app already ships.
 *
 * The verifier is base64url of 32 random bytes (43 chars, within the RFC's
 * 43-128 range). UUID-derived bytes surrender a couple of fixed bits per
 * block, which still leaves far more than the 128-bit security target.
 */

const BASE64URL_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

export function base64UrlEncode(bytes: Uint8Array): string {
  let out = ''
  let i = 0
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2]
    out +=
      BASE64URL_ALPHABET[(n >> 18) & 63] +
      BASE64URL_ALPHABET[(n >> 12) & 63] +
      BASE64URL_ALPHABET[(n >> 6) & 63] +
      BASE64URL_ALPHABET[n & 63]
  }
  const remaining = bytes.length - i
  if (remaining === 1) {
    const n = bytes[i] << 16
    out += BASE64URL_ALPHABET[(n >> 18) & 63] + BASE64URL_ALPHABET[(n >> 12) & 63]
  } else if (remaining === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8)
    out +=
      BASE64URL_ALPHABET[(n >> 18) & 63] +
      BASE64URL_ALPHABET[(n >> 12) & 63] +
      BASE64URL_ALPHABET[(n >> 6) & 63]
  }
  return out
}

function uuidToBytes(value: string): Uint8Array {
  const hex = String(value || '').replace(/-/g, '')
  if (!/^[0-9a-fA-F]{32}$/.test(hex)) {
    throw new Error('Quant ID: UUID generator returned an unexpected value')
  }
  const bytes = new Uint8Array(16)
  for (let i = 0; i < 16; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

export function randomBytes(length = 32): Uint8Array {
  if (!Number.isInteger(length) || length <= 0) {
    throw new Error('Quant ID: randomBytes length must be a positive integer')
  }
  const out = new Uint8Array(length)
  let offset = 0
  while (offset < length) {
    const chunk = uuidToBytes(uuid.v4())
    const take = Math.min(chunk.length, length - offset)
    out.set(chunk.subarray(0, take), offset)
    offset += take
  }
  return out
}

export function randomToken(length = 32): string {
  return base64UrlEncode(randomBytes(length))
}

export type PkcePair = {
  verifier: string
  challenge: string
  method: 'S256'
}

export function createPkcePair(): PkcePair {
  const verifier = base64UrlEncode(randomBytes(32))
  const digest = new Uint8Array(sha256.arrayBuffer(verifier))
  return {
    verifier,
    challenge: base64UrlEncode(digest),
    method: 'S256',
  }
}

export function createState(): string {
  return randomToken(32)
}

export function createNonce(): string {
  return randomToken(32)
}
