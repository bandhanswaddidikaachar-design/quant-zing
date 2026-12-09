// Validation for chat.bsky.convo message embeds (sendMessage / sendMessageBatch).
//
// Accepted embeds:
//   - null / undefined (no embed)
//   - app.bsky.embed.record      ({record: {uri: string, cid?: string}})
//   - chat.bsky.embed.joinLink   ({code: string})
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
export const DM_MAX_ASPECT_DIMENSION = 20000
const DM_MAX_CID_LENGTH = 128
const DM_MAX_URI_LENGTH = 512
const AT_URI_PATTERN = /^at:\/\/[^\s]+$/
const CID_PATTERN = /^[A-Za-z0-9]+$/
const JOIN_LINK_CODE_PATTERN = /^[^\s]{1,128}$/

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

// Rebuilds the images embed from validated fields only, so unknown fields
// sent by the client never reach storage. Blob mime type and size come from
// the server's blob metadata, not from the client's blob ref.
function validateImagesEmbed(store, embed, senderDid) {
  const images = embed.images
  if (!Array.isArray(images) || images.length < 1) {
    throw new DmEmbedError('Images embed requires at least one image')
  }
  if (images.length > DM_MAX_IMAGES) {
    throw new DmEmbedError(`Images embed allows at most ${DM_MAX_IMAGES} images`)
  }
  const canonicalImages = []
  for (const item of images) {
    if (!isPlainObject(item)) throw new DmEmbedError('Invalid image entry')
    const alt = item.alt === undefined ? '' : item.alt
    if (typeof alt !== 'string' || alt.length > DM_MAX_ALT_LENGTH) {
      throw new DmEmbedError('Image alt text must be a string of at most 1000 characters')
    }
    const cid = blobRefCid(item.image)
    if (!cid || cid.length > DM_MAX_CID_LENGTH) {
      throw new DmEmbedError('Image blob reference is missing')
    }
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
    const mimeType = String(meta.mimeType || '').toLowerCase()
    if (!DM_IMAGE_MIME_TYPES.has(mimeType)) {
      throw new DmEmbedError('Unsupported image type')
    }
    if (Number(meta.size || 0) > DM_MAX_IMAGE_BYTES) {
      throw new DmEmbedError(`Image blob exceeds ${DM_MAX_IMAGE_BYTES} bytes`)
    }
    const canonical = {
      image: {
        $type: 'blob',
        ref: {$link: cid},
        mimeType,
        size: Number(meta.size || 0),
      },
      alt,
    }
    if (item.aspectRatio !== undefined) {
      const ar = item.aspectRatio
      if (
        !isPlainObject(ar) ||
        !Number.isInteger(ar.width) ||
        !Number.isInteger(ar.height) ||
        ar.width < 1 ||
        ar.height < 1 ||
        ar.width > DM_MAX_ASPECT_DIMENSION ||
        ar.height > DM_MAX_ASPECT_DIMENSION
      ) {
        throw new DmEmbedError('Invalid image aspect ratio')
      }
      canonical.aspectRatio = {width: ar.width, height: ar.height}
    }
    canonicalImages.push(canonical)
  }
  return {$type: 'app.bsky.embed.images', images: canonicalImages}
}

function validateRecordEmbed(embed) {
  const record = embed.record
  if (!isPlainObject(record) || typeof record.uri !== 'string') {
    throw new DmEmbedError('Record embed requires record.uri')
  }
  if (record.uri.length > DM_MAX_URI_LENGTH || !AT_URI_PATTERN.test(record.uri)) {
    throw new DmEmbedError('Record embed uri must be a valid at:// URI')
  }
  const canonicalRecord = {uri: record.uri}
  if (record.cid !== undefined) {
    if (
      typeof record.cid !== 'string' ||
      record.cid.length > DM_MAX_CID_LENGTH ||
      !CID_PATTERN.test(record.cid)
    ) {
      throw new DmEmbedError('Record embed cid is invalid')
    }
    canonicalRecord.cid = record.cid
  }
  return {$type: 'app.bsky.embed.record', record: canonicalRecord}
}

function validateJoinLinkEmbed(embed) {
  const code = embed.code
  if (typeof code !== 'string' || !JOIN_LINK_CODE_PATTERN.test(code)) {
    throw new DmEmbedError('Join link embed requires a valid code')
  }
  return {$type: 'chat.bsky.embed.joinLink', code}
}

// Throws DmEmbedError when the embed is not allowed. Returns a canonical
// copy of the embed (known fields only) or null, so callers store exactly
// what was validated.
export function validateDmEmbed(store, embed, senderDid) {
  if (embed === null || embed === undefined) return null
  if (!isPlainObject(embed)) throw new DmEmbedError('Invalid embed')
  switch (embed.$type) {
    case 'app.bsky.embed.record':
      return validateRecordEmbed(embed)
    case 'chat.bsky.embed.joinLink':
      return validateJoinLinkEmbed(embed)
    case 'app.bsky.embed.images':
      return validateImagesEmbed(store, embed, senderDid)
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
