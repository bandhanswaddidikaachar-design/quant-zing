// Validation for chat.bsky.convo message embeds (sendMessage / sendMessageBatch).
//
// Accepted embeds:
//   - null / undefined (no embed)
//   - app.bsky.embed.record      ({record: {uri: string, cid?: string}})
//   - chat.bsky.embed.joinLink   (object, shape kept permissive as before)
//   - app.bsky.embed.images      (1-4 images, each blob uploaded by the sender)

export const DM_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
])
export const DM_MAX_IMAGES = 4
export const DM_MAX_ALT_LENGTH = 1000
// Same cap as the app.bsky.embed.images lexicon (maxSize) and the client's
// post image compression target.
export const DM_MAX_IMAGE_BYTES = 2000000

export class DmEmbedError extends Error {
  constructor(message) {
    super(message)
    this.name = 'DmEmbedError'
  }
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

// Accepts the JSON form of a BlobRef ({$type: 'blob', ref: {$link}, ...})
// and the legacy form ({cid, mimeType}). Returns the CID string or ''.
export function blobRefCid(blob) {
  if (!isPlainObject(blob)) return ''
  if (isPlainObject(blob.ref) && typeof blob.ref.$link === 'string') {
    return blob.ref.$link
  }
  if (typeof blob.ref === 'string') return blob.ref
  if (typeof blob.cid === 'string') return blob.cid
  return ''
}

function validateImagesEmbed(store, embed, senderDid) {
  const images = embed.images
  if (!Array.isArray(images) || images.length < 1) {
    throw new DmEmbedError('Images embed requires at least one image')
  }
  if (images.length > DM_MAX_IMAGES) {
    throw new DmEmbedError(`Images embed allows at most ${DM_MAX_IMAGES} images`)
  }
  for (const item of images) {
    if (!isPlainObject(item)) throw new DmEmbedError('Invalid image entry')
    const alt = item.alt === undefined ? '' : item.alt
    if (typeof alt !== 'string' || alt.length > DM_MAX_ALT_LENGTH) {
      throw new DmEmbedError('Image alt text must be a string of at most 1000 characters')
    }
    const cid = blobRefCid(item.image)
    if (!cid) throw new DmEmbedError('Image blob reference is missing')
    const meta = store.getBlobMeta(cid)
    // One message for "missing" and "not yours" so the error is not an oracle
    // for which CIDs exist.
    const owned =
      meta &&
      (typeof store.isBlobOwner === 'function'
        ? store.isBlobOwner(cid, senderDid)
        : meta.did === senderDid)
    if (!owned) {
      throw new DmEmbedError('Image blob not found or not uploaded by the sender')
    }
    if (!DM_IMAGE_MIME_TYPES.has(String(meta.mimeType || '').toLowerCase())) {
      throw new DmEmbedError('Unsupported image type')
    }
    if (Number(meta.size || 0) > DM_MAX_IMAGE_BYTES) {
      throw new DmEmbedError(`Image blob exceeds ${DM_MAX_IMAGE_BYTES} bytes`)
    }
    if (item.aspectRatio !== undefined) {
      const ar = item.aspectRatio
      if (
        !isPlainObject(ar) ||
        !Number.isInteger(ar.width) ||
        !Number.isInteger(ar.height) ||
        ar.width < 1 ||
        ar.height < 1
      ) {
        throw new DmEmbedError('Invalid image aspect ratio')
      }
    }
  }
}

// Throws DmEmbedError when the embed is not allowed. Returns the embed
// (or null) unchanged so callers can store it as-is.
export function validateDmEmbed(store, embed, senderDid) {
  if (embed === null || embed === undefined) return null
  if (!isPlainObject(embed)) throw new DmEmbedError('Invalid embed')
  switch (embed.$type) {
    case 'app.bsky.embed.record':
      if (!isPlainObject(embed.record) || typeof embed.record.uri !== 'string') {
        throw new DmEmbedError('Record embed requires record.uri')
      }
      return embed
    case 'chat.bsky.embed.joinLink':
      return embed
    case 'app.bsky.embed.images':
      validateImagesEmbed(store, embed, senderDid)
      return embed
    default:
      throw new DmEmbedError('Unsupported embed type')
  }
}

// Validates a whole message input ({text, embed}). Text may be empty only
// when an embed is present.
export function validateDmMessageInput(store, message, senderDid) {
  const text = String(message?.text || '')
  const embed = validateDmEmbed(store, message?.embed, senderDid)
  if (!text.trim() && !embed) {
    throw new DmEmbedError('Message text is required when no embed is attached')
  }
  return {text, embed}
}
