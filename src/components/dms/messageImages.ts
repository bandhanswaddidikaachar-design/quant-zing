import {type $Typed, getBlobCidString} from '@atproto/lex'

import {QUANTZING_SERVICE} from '#/lib/constants'
import {type app} from '#/lexicons'

const MAX_IMAGES = 4
const SAFE_URI = /^(https?:|file:|blob:|data:image\/)/i

type ViewImage = app.bsky.embed.images.ViewImage
type ImagesView = $Typed<app.bsky.embed.images.View>

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

/**
 * The CID of a blob ref as it arrives over JSON. Chat endpoints return the
 * stored embed as-is, so the ref can be `{$link}`, a plain string, a CID
 * object, or the legacy `{cid}` shape.
 */
export function dmBlobCid(blob: unknown): string | undefined {
  if (!isRecord(blob)) return undefined
  const ref = blob.ref
  if (isRecord(ref) && typeof ref.$link === 'string') {
    return ref.$link || undefined
  }
  if (typeof ref === 'string') return ref || undefined
  if (typeof blob.cid === 'string') return blob.cid || undefined
  try {
    const cid = getBlobCidString(
      blob as unknown as Parameters<typeof getBlobCidString>[0],
    )
    return typeof cid === 'string' && cid && cid !== '[object Object]'
      ? cid
      : undefined
  } catch {
    return undefined
  }
}

export function dmBlobUrl(did: string, cid: string): string {
  return `${QUANTZING_SERVICE}/blob/${encodeURIComponent(did)}/${encodeURIComponent(cid)}`
}

function aspectRatioOf(v: unknown): ViewImage['aspectRatio'] {
  if (!isRecord(v)) return undefined
  const {width, height} = v
  if (
    typeof width === 'number' &&
    typeof height === 'number' &&
    width > 0 &&
    height > 0
  ) {
    return {width, height}
  }
  return undefined
}

function altOf(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

/**
 * The images view for a chat message, or undefined when the message has no
 * photos. Sent messages carry the optimistic `#view` form; messages read back
 * from the server carry the input form with blob refs, which load from the
 * sender's blob URL. The same URL serves thumb and fullsize because the
 * thumbnail route is not guaranteed to exist.
 */
export function getDmImagesView(
  embed: unknown,
  senderDid: string | undefined,
): ImagesView | undefined {
  if (!isRecord(embed) || !Array.isArray(embed.images)) return undefined

  const images: ViewImage[] = []
  if (embed.$type === 'app.bsky.embed.images#view') {
    for (const img of embed.images.slice(0, MAX_IMAGES)) {
      if (!isRecord(img)) continue
      const {thumb, fullsize} = img
      if (typeof fullsize !== 'string' || !SAFE_URI.test(fullsize)) continue
      const thumbUri =
        typeof thumb === 'string' && SAFE_URI.test(thumb) ? thumb : fullsize
      images.push({
        thumb: thumbUri as ViewImage['thumb'],
        fullsize: fullsize as ViewImage['fullsize'],
        alt: altOf(img.alt),
        aspectRatio: aspectRatioOf(img.aspectRatio),
      })
    }
  } else if (embed.$type === 'app.bsky.embed.images' && senderDid) {
    for (const img of embed.images.slice(0, MAX_IMAGES)) {
      if (!isRecord(img)) continue
      const cid = dmBlobCid(img.image)
      if (!cid) continue
      const url = dmBlobUrl(senderDid, cid) as ViewImage['fullsize']
      images.push({
        thumb: url,
        fullsize: url,
        alt: altOf(img.alt),
        aspectRatio: aspectRatioOf(img.aspectRatio),
      })
    }
  } else {
    return undefined
  }

  if (images.length === 0) return undefined
  return {$type: 'app.bsky.embed.images#view', images}
}
