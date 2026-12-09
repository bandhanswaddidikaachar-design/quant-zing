import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {Readable} from 'node:stream'
import {handleQuantZingPds} from '../quantzing-pds.mjs'
import {closeAllStores, getStore} from '../quantzing-store.mjs'

console.log('DM photo embed (chat.bsky.convo.sendMessage) test suite\n')

let passCount = 0
let failCount = 0

async function runTest(name, fn) {
  try {
    await fn()
    console.log(`  PASS: ${name}`)
    passCount++
  } catch (err) {
    console.error(`  FAIL: ${name}`)
    console.error(`     ${err.stack || err.message}`)
    failCount++
  }
}

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quantzing-dm-embed-'))
process.env.QUANTZING_DATA_DIR = tempDir

function createMockReq({method = 'GET', url = '/', headers = {}, body = null}) {
  const payload = body ? Buffer.from(JSON.stringify(body)) : Buffer.alloc(0)
  const stream = Readable.from([payload])
  stream.method = method
  stream.url = url
  stream.headers = {
    host: 'quantzing.com',
    'content-type': 'application/json',
    'x-forwarded-for': '203.0.113.9',
    ...headers,
  }
  stream.socket = {remoteAddress: '203.0.113.9'}
  return stream
}

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    chunks: [],
    writableEnded: false,
    writeHead(code, headers = {}) {
      res.statusCode = code
      Object.assign(res.headers, headers)
      return res
    },
    setHeader(k, v) {
      res.headers[k.toLowerCase()] = v
      return res
    },
    write(chunk) {
      res.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
      return true
    },
    end(chunk) {
      if (chunk) {
        res.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
      }
      res.writableEnded = true
      const full = Buffer.concat(res.chunks).toString('utf8')
      try {
        res.body = JSON.parse(full)
      } catch {
        res.body = full
      }
      return res
    },
  }
  return res
}

async function call({method = 'GET', url, token, body}) {
  const headers = {}
  if (token) headers.authorization = `Bearer ${token}`
  const req = createMockReq({method, url, headers, body})
  const res = createMockRes()
  const handled = await handleQuantZingPds(req, res)
  assert.equal(handled, true, `handler must handle ${method} ${url}`)
  return res
}

async function uploadRaw({token, bytes, contentType}) {
  const stream = Readable.from([bytes])
  stream.method = 'POST'
  stream.url = '/xrpc/com.atproto.repo.uploadBlob'
  stream.headers = {
    host: 'quantzing.com',
    'content-type': contentType,
    'x-forwarded-for': '203.0.113.9',
    authorization: `Bearer ${token}`,
  }
  stream.socket = {remoteAddress: '203.0.113.9'}
  const res = createMockRes()
  const handled = await handleQuantZingPds(stream, res)
  assert.equal(handled, true, 'handler must handle uploadBlob')
  return res
}

function makeAccount(store, {did, handle, password}) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(password, salt, 64).toString('hex')
  return store.upsertAccount({
    did,
    handle,
    email: `${handle.split('.')[0]}@quantzing.com`,
    passwordHash: hash,
    passwordSalt: salt,
    status: 'active',
    role: 'user',
  })
}

async function login(identifier, password) {
  const res = await call({
    method: 'POST',
    url: '/xrpc/com.atproto.server.createSession',
    body: {identifier, password},
  })
  assert.equal(res.statusCode, 200, `login failed: ${JSON.stringify(res.body)}`)
  return res.body.accessJwt
}

const store = getStore(tempDir)
const PW = 'dm-embed-test-password-1'
const alice = makeAccount(store, {
  did: 'did:plc:dmembedalice00000000001',
  handle: 'dmalice.quantzing.com',
  password: PW,
})
const bob = makeAccount(store, {
  did: 'did:plc:dmembedbob0000000000001',
  handle: 'dmbob.quantzing.com',
  password: PW,
})
const carol = makeAccount(store, {
  did: 'did:plc:dmembedcarol00000000001',
  handle: 'dmcarol.quantzing.com',
  password: PW,
})

const aliceToken = await login('dmalice.quantzing.com', PW)
const carolToken = await login('dmcarol.quantzing.com', PW)
const bobToken = await login('dmbob.quantzing.com', PW)

const convo = store.createConvo({
  id: 'dmembedconvo1',
  members: [alice.did, bob.did],
  rev: '2222222222222',
})

const ALICE_CID = 'bafkreidmembedalicephoto0000000000000000000000000000001'
const BOB_CID = 'bafkreidmembedbobphoto000000000000000000000000000000001'
const ALICE_PDF_CID = 'bafkreidmembedalicepdf00000000000000000000000000000001'
store.putBlobMeta({cid: ALICE_CID, did: alice.did, mimeType: 'image/jpeg', size: 1234})
store.putBlobMeta({cid: BOB_CID, did: bob.did, mimeType: 'image/png', size: 1234})
store.putBlobMeta({
  cid: ALICE_PDF_CID,
  did: alice.did,
  mimeType: 'application/pdf',
  size: 1234,
})
const ALICE_BIG_CID = 'bafkreidmembedalicebig00000000000000000000000000000001'
store.putBlobMeta({
  cid: ALICE_BIG_CID,
  did: alice.did,
  mimeType: 'image/jpeg',
  size: 2000001,
})

function blobRef(cid, mimeType = 'image/jpeg') {
  return {$type: 'blob', ref: {$link: cid}, mimeType, size: 1234}
}

function imagesEmbed(cid, extra = {}) {
  return {
    $type: 'app.bsky.embed.images',
    images: [
      {image: blobRef(cid), alt: '', aspectRatio: {width: 4, height: 3}, ...extra},
    ],
  }
}

function send(token, message, convoId = convo.id) {
  return call({
    method: 'POST',
    url: '/xrpc/chat.bsky.convo.sendMessage',
    token,
    body: {convoId, message},
  })
}

await runTest('valid image embed with empty text is accepted and returned by getMessages', async () => {
  const res = await send(aliceToken, {text: '', embed: imagesEmbed(ALICE_CID)})
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  assert.equal(res.body.embed?.$type, 'app.bsky.embed.images')
  const list = await call({
    url: `/xrpc/chat.bsky.convo.getMessages?convoId=${convo.id}`,
    token: aliceToken,
  })
  assert.equal(list.statusCode, 200, JSON.stringify(list.body))
  const found = list.body.messages.find(m => m.id === res.body.id)
  assert.ok(found, 'sent message must be listed')
  assert.equal(found.embed?.$type, 'app.bsky.embed.images')
  assert.equal(found.embed.images[0].image.ref.$link, ALICE_CID)
})

await runTest('unknown blob CID is rejected', async () => {
  const res = await send(aliceToken, {
    text: 'hi',
    embed: imagesEmbed('bafkreidmembedmissing00000000000000000000000000000001'),
  })
  assert.equal(res.statusCode, 400)
  assert.equal(res.body.error, 'InvalidRequest')
})

await runTest("another user's blob is rejected", async () => {
  const res = await send(aliceToken, {text: 'hi', embed: imagesEmbed(BOB_CID)})
  assert.equal(res.statusCode, 400)
  assert.equal(res.body.error, 'InvalidRequest')
})

await runTest('image blob over the size cap is rejected', async () => {
  const res = await send(aliceToken, {text: 'x', embed: imagesEmbed(ALICE_BIG_CID)})
  assert.equal(res.statusCode, 400)
  assert.equal(res.body.error, 'InvalidRequest')
})

await runTest('non-image blob, too many images and long alt are rejected', async () => {
  const pdf = await send(aliceToken, {text: 'x', embed: imagesEmbed(ALICE_PDF_CID)})
  assert.equal(pdf.statusCode, 400)
  const five = await send(aliceToken, {
    text: 'x',
    embed: {
      $type: 'app.bsky.embed.images',
      images: Array.from({length: 5}, () => ({image: blobRef(ALICE_CID), alt: ''})),
    },
  })
  assert.equal(five.statusCode, 400)
  const longAlt = await send(aliceToken, {
    text: 'x',
    embed: imagesEmbed(ALICE_CID, {alt: 'a'.repeat(1001)}),
  })
  assert.equal(longAlt.statusCode, 400)
})

await runTest('unsupported embed type is rejected', async () => {
  const res = await send(aliceToken, {
    text: 'hi',
    embed: {$type: 'app.bsky.embed.external', external: {uri: 'https://example.com'}},
  })
  assert.equal(res.statusCode, 400)
  assert.equal(res.body.error, 'InvalidRequest')
})

await runTest('empty text without embed is rejected', async () => {
  const res = await send(aliceToken, {text: '   '})
  assert.equal(res.statusCode, 400)
  assert.equal(res.body.error, 'InvalidRequest')
})

await runTest('non-member cannot send', async () => {
  const res = await send(carolToken, {text: 'hello'})
  assert.equal(res.statusCode, 403)
})

await runTest('record embed (post share) is still accepted', async () => {
  const res = await send(aliceToken, {
    text: '',
    embed: {
      $type: 'app.bsky.embed.record',
      record: {
        uri: `at://${bob.did}/app.bsky.feed.post/3kdmembedpost1`,
        cid: 'bafyreidmembedpostcid000000000000000000000000000000001',
      },
    },
  })
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  assert.equal(res.body.embed?.$type, 'app.bsky.embed.record')
})

await runTest('sendMessageBatch validates every item before sending', async () => {
  const before = await call({
    url: `/xrpc/chat.bsky.convo.getMessages?convoId=${convo.id}`,
    token: aliceToken,
  })
  const res = await call({
    method: 'POST',
    url: '/xrpc/chat.bsky.convo.sendMessageBatch',
    token: aliceToken,
    body: {
      items: [
        {convoId: convo.id, message: {text: 'ok'}},
        {convoId: convo.id, message: {text: 'bad', embed: imagesEmbed(BOB_CID)}},
      ],
    },
  })
  assert.equal(res.statusCode, 400)
  const after = await call({
    url: `/xrpc/chat.bsky.convo.getMessages?convoId=${convo.id}`,
    token: aliceToken,
  })
  assert.equal(after.body.messages.length, before.body.messages.length)
  const ok = await call({
    method: 'POST',
    url: '/xrpc/chat.bsky.convo.sendMessageBatch',
    token: aliceToken,
    body: {
      items: [{convoId: convo.id, message: {text: '', embed: imagesEmbed(ALICE_CID)}}],
    },
  })
  assert.equal(ok.statusCode, 200, JSON.stringify(ok.body))
  assert.equal(ok.body.items.length, 1)
})

await runTest('re-uploading identical bytes keeps the first owner and mime type', async () => {
  const bytes = crypto.randomBytes(512)
  const first = await uploadRaw({token: aliceToken, bytes, contentType: 'image/jpeg'})
  assert.equal(first.statusCode, 200, JSON.stringify(first.body))
  const cid = first.body.blob.ref.$link
  const second = await uploadRaw({token: bobToken, bytes, contentType: 'image/png'})
  assert.equal(second.statusCode, 200, JSON.stringify(second.body))
  assert.equal(second.body.blob.ref.$link, cid)
  assert.equal(second.body.blob.mimeType, 'image/jpeg', 'stored mime must not change')
  const meta = store.getBlobMeta(cid)
  assert.equal(meta.did, alice.did, 'first owner must be kept')
  assert.equal(meta.mimeType, 'image/jpeg')
  const aliceSend = await send(aliceToken, {text: '', embed: imagesEmbed(cid)})
  assert.equal(aliceSend.statusCode, 200, JSON.stringify(aliceSend.body))
  const bobSend = await send(bobToken, {text: '', embed: imagesEmbed(cid)})
  assert.equal(bobSend.statusCode, 200, 'second uploader also owns the bytes')
  const carolSend = await send(carolToken, {text: '', embed: imagesEmbed(cid)})
  assert.notEqual(carolSend.statusCode, 200, 'non-uploader must still be rejected')
})

await runTest('svg blob (non-allowed mime) is rejected as an image embed', async () => {
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><!-- ${crypto
      .randomBytes(8)
      .toString('hex')} --><rect width="4" height="4"/></svg>`,
  )
  const up = await uploadRaw({token: aliceToken, bytes: svg, contentType: 'image/svg+xml'})
  assert.equal(up.statusCode, 200, JSON.stringify(up.body))
  const cid = up.body.blob.ref.$link
  const res = await send(aliceToken, {text: 'x', embed: imagesEmbed(cid, {})})
  assert.equal(res.statusCode, 400)
  assert.equal(res.body.error, 'InvalidRequest')
})

await runTest('sendMessageBatch with a non-member convo later in the batch sends nothing', async () => {
  const foreign = store.createConvo({
    id: 'dmembedconvo2',
    members: [bob.did, carol.did],
    rev: '3333333333333',
  })
  const listMessages = () =>
    call({
      url: `/xrpc/chat.bsky.convo.getMessages?convoId=${convo.id}`,
      token: aliceToken,
    })
  const before = await listMessages()
  const res = await call({
    method: 'POST',
    url: '/xrpc/chat.bsky.convo.sendMessageBatch',
    token: aliceToken,
    body: {
      items: [
        {convoId: convo.id, message: {text: 'first item must not be sent'}},
        {convoId: foreign.id, message: {text: 'not a member here'}},
      ],
    },
  })
  assert.equal(res.statusCode, 403)
  const after = await listMessages()
  assert.equal(after.body.messages.length, before.body.messages.length)
  assert.ok(
    !after.body.messages.some(m => m.text === 'first item must not be sent'),
    'earlier batch item must not be stored',
  )
})

await runTest('blobs attached to a DM are served with private, no-store caching', async () => {
  const bytes = crypto.randomBytes(256)
  const up = await uploadRaw({token: aliceToken, bytes, contentType: 'image/jpeg'})
  assert.equal(up.statusCode, 200, JSON.stringify(up.body))
  const cid = up.body.blob.ref.$link
  const head = () =>
    call({method: 'HEAD', url: `/blob/${encodeURIComponent(alice.did)}/${cid}`})
  const beforeSend = await head()
  assert.equal(beforeSend.statusCode, 200)
  assert.match(String(beforeSend.headers['cache-control']), /public/)
  const sent = await send(aliceToken, {text: '', embed: imagesEmbed(cid)})
  assert.equal(sent.statusCode, 200, JSON.stringify(sent.body))
  const afterSend = await head()
  assert.equal(afterSend.statusCode, 200)
  assert.equal(afterSend.headers['cache-control'], 'private, no-store')
})

await runTest('stored embed keeps known fields only and joinLink/record are validated', async () => {
  const res = await send(aliceToken, {
    text: '',
    embed: {
      $type: 'app.bsky.embed.images',
      evil: 'x',
      images: [
        {
          image: {...blobRef(ALICE_CID), extra: 'y', mimeType: 'text/html'},
          alt: 'ok',
          aspectRatio: {width: 4, height: 3, extra: 1},
          junk: {a: 1},
        },
      ],
    },
  })
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  assert.deepEqual(Object.keys(res.body.embed).sort(), ['$type', 'images'])
  const img = res.body.embed.images[0]
  assert.deepEqual(Object.keys(img).sort(), ['alt', 'aspectRatio', 'image'])
  assert.deepEqual(img.aspectRatio, {width: 4, height: 3})
  assert.equal(img.image.mimeType, 'image/jpeg', 'mime comes from the server')
  assert.equal(img.image.extra, undefined)
  const badJoin = await send(aliceToken, {
    text: 'x',
    embed: {$type: 'chat.bsky.embed.joinLink', code: {nested: true}},
  })
  assert.equal(badJoin.statusCode, 400)
  const badRecord = await send(aliceToken, {
    text: 'x',
    embed: {$type: 'app.bsky.embed.record', record: {uri: 'https://example.com/x'}},
  })
  assert.equal(badRecord.statusCode, 400)
  const hugeAspect = await send(aliceToken, {
    text: 'x',
    embed: imagesEmbed(ALICE_CID, {aspectRatio: {width: 1e9, height: 1}}),
  })
  assert.equal(hugeAspect.statusCode, 400)
})

closeAllStores()
try {
  fs.rmSync(tempDir, {recursive: true, force: true})
} catch {}

console.log(`\n${passCount} passed, ${failCount} failed`)
process.exit(failCount > 0 ? 1 : 0)
