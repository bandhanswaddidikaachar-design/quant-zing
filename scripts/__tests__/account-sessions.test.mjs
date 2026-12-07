import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {Readable} from 'node:stream'
import {
  describeUserAgent,
  handleQuantZingPds,
  ipPrefixForDisplay,
  signJwt,
} from '../quantzing-pds.mjs'
import {closeAllStores, getStore} from '../quantzing-store.mjs'

console.log('Account sessions (Settings > Sessions) test suite\n')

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

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quantzing-sessions-'))
process.env.QUANTZING_DATA_DIR = tempDir

const UA_CHROME_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const UA_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

function createMockReq({
  method = 'GET',
  url = '/',
  headers = {},
  body = null,
  ip = '203.0.113.7',
}) {
  const payload = body ? Buffer.from(JSON.stringify(body)) : Buffer.alloc(0)
  const stream = Readable.from([payload])
  stream.method = method
  stream.url = url
  stream.headers = {
    host: 'quantzing.com',
    'content-type': 'application/json',
    'x-forwarded-for': ip,
    ...headers,
  }
  stream.socket = {remoteAddress: ip}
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

async function call({method = 'GET', url, token, body, ua, ip}) {
  const headers = {}
  if (token) headers.authorization = `Bearer ${token}`
  if (ua) headers['user-agent'] = ua
  const req = createMockReq({method, url, headers, body, ip})
  const res = createMockRes()
  const handled = await handleQuantZingPds(req, res)
  assert.equal(handled, true, `handler must handle ${method} ${url}`)
  return res
}

const SESSIONS = '/api/quantzing/account/sessions'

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

async function login(identifier, password, ua) {
  const res = await call({
    method: 'POST',
    url: '/xrpc/com.atproto.server.createSession',
    body: {identifier, password},
    ua,
  })
  assert.equal(res.statusCode, 200, `login failed: ${JSON.stringify(res.body)}`)
  assert.ok(res.body.accessJwt && res.body.refreshJwt)
  return res.body
}

const store = getStore(tempDir)
const BOB_PW = 'bob-correct-horse-1'
const ALICE_PW = 'alice-battery-staple-2'
const bob = makeAccount(store, {
  did: 'did:plc:bobsessionstest000000001',
  handle: 'bob.quantzing.com',
  password: BOB_PW,
})
const alice = makeAccount(store, {
  did: 'did:plc:alicesessionstest0000001',
  handle: 'alicesess.quantzing.com',
  password: ALICE_PW,
})

await runTest('describeUserAgent and ipPrefixForDisplay summarize without full IPs', () => {
  assert.equal(describeUserAgent(UA_CHROME_WIN), 'Chrome on Windows')
  assert.equal(describeUserAgent(UA_IPHONE), 'Safari on iPhone')
  assert.equal(describeUserAgent(''), 'Unknown device')
  assert.equal(ipPrefixForDisplay('203.0.113.7'), '203.0.113.*')
  assert.equal(ipPrefixForDisplay('::ffff:198.51.100.9'), '198.51.100.*')
  assert.equal(ipPrefixForDisplay('2001:db8:abcd:12::1'), '2001:db8:abcd::*')
  assert.equal(ipPrefixForDisplay('garbage'), '')
})

const bobWeb = await login(bob.handle, BOB_PW, UA_CHROME_WIN)
const bobPhone = await login(bob.handle, BOB_PW, UA_IPHONE)
const aliceWeb = await login(alice.handle, ALICE_PW, UA_CHROME_WIN)

let phoneSessionId = ''
let webSessionId = ''

await runTest('GET lists only the caller\'s sessions, marks current, hides raw sids', async () => {
  const res = await call({url: SESSIONS, token: bobWeb.accessJwt})
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.callerHasSession, true)
  assert.equal(res.body.canRevoke, true)
  assert.equal(res.body.sessions.length, 2)
  const current = res.body.sessions.filter(s => s.current)
  assert.equal(current.length, 1)
  assert.equal(current[0].deviceLabel, 'Chrome on Windows')
  assert.equal(current[0].ipPrefix, '203.0.113.*')
  const phone = res.body.sessions.find(s => !s.current)
  assert.equal(phone.deviceLabel, 'Safari on iPhone')
  assert.match(phone.id, /^[0-9a-f]{24}$/)
  phoneSessionId = phone.id
  webSessionId = current[0].id
  const raw = JSON.stringify(res.body)
  const bobWebSid = JSON.parse(
    Buffer.from(bobWeb.accessJwt.split('.')[1], 'base64url').toString(),
  ).sid
  assert.ok(bobWebSid, 'access token must carry a sid')
  assert.ok(!raw.includes(bobWebSid), 'raw sid must never be listed')
})

await runTest('unauthenticated and unknown sessions endpoints are rejected', async () => {
  const anon = await call({url: SESSIONS})
  assert.equal(anon.statusCode, 401)
  const unknown = await call({url: `${SESSIONS}/nope`, token: bobWeb.accessJwt})
  assert.equal(unknown.statusCode, 404)
})

await runTest('refresh tokens cannot call the sessions API', async () => {
  const res = await call({url: SESSIONS, token: bobWeb.refreshJwt})
  assert.equal(res.statusCode, 401)
})

await runTest('revoke with a wrong or missing password returns 401 and changes nothing', async () => {
  const wrong = await call({
    method: 'POST',
    url: `${SESSIONS}/revoke`,
    token: bobWeb.accessJwt,
    body: {id: phoneSessionId, password: 'not-it'},
  })
  assert.equal(wrong.statusCode, 401)
  assert.equal(wrong.body.error, 'InvalidPassword')
  const missing = await call({
    method: 'POST',
    url: `${SESSIONS}/revoke`,
    token: bobWeb.accessJwt,
    body: {id: phoneSessionId},
  })
  assert.equal(missing.statusCode, 401)
  const stillOk = await call({url: SESSIONS, token: bobPhone.accessJwt})
  assert.equal(stillOk.statusCode, 200)
})

await runTest('another account\'s session id is 404 (no IDOR) and stays alive', async () => {
  const aliceList = await call({url: SESSIONS, token: aliceWeb.accessJwt})
  const aliceId = aliceList.body.sessions[0].id
  const res = await call({
    method: 'POST',
    url: `${SESSIONS}/revoke`,
    token: bobWeb.accessJwt,
    body: {id: aliceId, password: BOB_PW},
  })
  assert.equal(res.statusCode, 404)
  const aliceStill = await call({url: SESSIONS, token: aliceWeb.accessJwt})
  assert.equal(aliceStill.statusCode, 200)
})

await runTest('revoking the current session is refused with 400', async () => {
  const res = await call({
    method: 'POST',
    url: `${SESSIONS}/revoke`,
    token: bobWeb.accessJwt,
    body: {id: webSessionId, password: BOB_PW},
  })
  assert.equal(res.statusCode, 400)
})

await runTest('revoke ends the target session: its access and refresh tokens stop working', async () => {
  const res = await call({
    method: 'POST',
    url: `${SESSIONS}/revoke`,
    token: bobWeb.accessJwt,
    body: {id: phoneSessionId, password: BOB_PW},
  })
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  const access = await call({url: SESSIONS, token: bobPhone.accessJwt})
  assert.equal(access.statusCode, 401)
  const refresh = await call({
    method: 'POST',
    url: '/xrpc/com.atproto.server.refreshSession',
    token: bobPhone.refreshJwt,
  })
  assert.equal(refresh.statusCode, 401)
  const list = await call({url: SESSIONS, token: bobWeb.accessJwt})
  assert.equal(list.body.sessions.length, 1)
})

await runTest('refreshSession keeps the session id across token rotation', async () => {
  const res = await call({
    method: 'POST',
    url: '/xrpc/com.atproto.server.refreshSession',
    token: bobWeb.refreshJwt,
  })
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  const sidOf = jwt =>
    JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()).sid
  assert.equal(sidOf(res.body.accessJwt), sidOf(bobWeb.accessJwt))
  bobWeb.accessJwt = res.body.accessJwt
  bobWeb.refreshJwt = res.body.refreshJwt
  const list = await call({url: SESSIONS, token: bobWeb.accessJwt})
  assert.equal(list.body.sessions.length, 1)
  assert.equal(list.body.sessions[0].current, true)
})

await runTest('app-password sessions are listed but cannot revoke (403)', async () => {
  const created = await call({
    method: 'POST',
    url: '/xrpc/com.atproto.server.createAppPassword',
    token: bobWeb.accessJwt,
    body: {name: 'Feed reader'},
  })
  assert.equal(created.statusCode, 200, JSON.stringify(created.body))
  const app = await login(bob.handle, created.body.password, UA_IPHONE)
  const list = await call({url: SESSIONS, token: app.accessJwt})
  assert.equal(list.statusCode, 200)
  assert.equal(list.body.canRevoke, false)
  const mine = list.body.sessions.find(s => s.current)
  assert.equal(mine.appPassword, 'Feed reader')
  const res = await call({
    method: 'POST',
    url: `${SESSIONS}/revoke-others`,
    token: app.accessJwt,
    body: {password: BOB_PW},
  })
  assert.equal(res.statusCode, 403)

  // Revoking the app password ends the sessions that signed in with it.
  const revokeAp = await call({
    method: 'POST',
    url: '/xrpc/com.atproto.server.revokeAppPassword',
    token: bobWeb.accessJwt,
    body: {name: 'feed reader'},
  })
  assert.ok(revokeAp.statusCode === 200, JSON.stringify(revokeAp.body))
  const after = await call({url: SESSIONS, token: app.accessJwt})
  assert.equal(after.statusCode, 401)
})

await runTest('deleteSession (log out) removes the session row', async () => {
  const extra = await login(bob.handle, BOB_PW, UA_IPHONE)
  const out = await call({
    method: 'POST',
    url: '/xrpc/com.atproto.server.deleteSession',
    token: extra.refreshJwt,
  })
  assert.equal(out.statusCode, 200, JSON.stringify(out.body))
  const access = await call({url: SESSIONS, token: extra.accessJwt})
  assert.equal(access.statusCode, 401)
  const list = await call({url: SESSIONS, token: bobWeb.accessJwt})
  assert.equal(list.body.sessions.length, 1)
})

const legacyAccess = signJwt(store, {
  did: bob.did,
  scope: 'com.atproto.access',
  ttlSeconds: 3600,
  tv: 1,
})
const legacyRefresh = signJwt(store, {
  did: bob.did,
  scope: 'com.atproto.refresh',
  ttlSeconds: 3600,
  tv: 1,
})
let upgraded = null

await runTest('legacy sid-less token can list but must upgrade (409) before revoking', async () => {
  const list = await call({url: SESSIONS, token: legacyAccess})
  assert.equal(list.statusCode, 200)
  assert.equal(list.body.callerHasSession, false)
  assert.equal(list.body.canRevoke, false)
  const res = await call({
    method: 'POST',
    url: `${SESSIONS}/revoke-others`,
    token: legacyAccess,
    body: {password: BOB_PW},
  })
  assert.equal(res.statusCode, 409)
  assert.equal(res.body.error, 'SessionUpgradeRequired')
})

await runTest('refreshing a legacy refresh token upgrades it into a listed session', async () => {
  const res = await call({
    method: 'POST',
    url: '/xrpc/com.atproto.server.refreshSession',
    token: legacyRefresh,
    ua: UA_IPHONE,
  })
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  upgraded = res.body
  const list = await call({url: SESSIONS, token: upgraded.accessJwt})
  assert.equal(list.body.callerHasSession, true)
  assert.equal(list.body.sessions.length, 2)
})

await runTest('revoke-others ends every other session, legacy tokens included', async () => {
  const res = await call({
    method: 'POST',
    url: `${SESSIONS}/revoke-others`,
    token: bobWeb.accessJwt,
    body: {password: BOB_PW},
  })
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  assert.equal(res.body.revoked, 1)
  const up = await call({url: SESSIONS, token: upgraded.accessJwt})
  assert.equal(up.statusCode, 401)
  const legacy = await call({url: SESSIONS, token: legacyAccess})
  assert.equal(legacy.statusCode, 401, 'sid-less tokens issued before the cutoff die')
  const mine = await call({url: SESSIONS, token: bobWeb.accessJwt})
  assert.equal(mine.statusCode, 200)
  assert.equal(mine.body.sessions.length, 1)
  const aliceStill = await call({url: SESSIONS, token: aliceWeb.accessJwt})
  assert.equal(aliceStill.statusCode, 200, 'other accounts are untouched')
})

await runTest('new logins after revoke-others still work', async () => {
  const fresh = await login(bob.handle, BOB_PW, UA_IPHONE)
  const list = await call({url: SESSIONS, token: fresh.accessJwt})
  assert.equal(list.statusCode, 200)
  assert.equal(list.body.sessions.length, 2)
})

// --- Review fixes -----------------------------------------------------------

async function loginFrom(identifier, password, ua, ip) {
  const res = await call({
    method: 'POST',
    url: '/xrpc/com.atproto.server.createSession',
    body: {identifier, password},
    ua,
    ip,
  })
  assert.equal(res.statusCode, 200, `login failed: ${JSON.stringify(res.body)}`)
  return res.body
}

async function callRaw({method = 'POST', url, token, raw}) {
  const req = createMockReq({method, url, headers: {authorization: `Bearer ${token}`}})
  const payload = Buffer.from(raw)
  const stream = Readable.from([payload])
  Object.assign(stream, {
    method: req.method,
    url: req.url,
    headers: req.headers,
    socket: req.socket,
  })
  const res = createMockRes()
  await handleQuantZingPds(stream, res)
  return res
}

function sidOf(jwt) {
  const part = jwt.split('.')[1]
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')).sid
}

const publicId = sid =>
  crypto.createHash('sha256').update(`qz-session:${sid}`).digest('hex').slice(0, 24)

const refresh = token =>
  call({
    method: 'POST',
    url: '/xrpc/com.atproto.server.refreshSession',
    token,
    ua: UA_IPHONE,
  })

await runTest('ipPrefixForDisplay never exposes host groups after ::', () => {
  assert.equal(ipPrefixForDisplay('2001:db8::1'), '2001:db8::*')
  assert.equal(ipPrefixForDisplay('2001:db8:abcd:12::1'), '2001:db8:abcd::*')
  assert.equal(ipPrefixForDisplay('fe80::1%eth0'), 'fe80::*')
  assert.equal(ipPrefixForDisplay('::1'), '')
})

const CAROL_PW = 'carol-tr0ub4dor-3'
const carol = makeAccount(store, {
  did: 'did:plc:carolsessionstest00000001',
  handle: 'carol.quantzing.com',
  password: CAROL_PW,
})
const carolWeb = await loginFrom(carol.handle, CAROL_PW, UA_CHROME_WIN, '198.51.100.10')
const carolStolen = await loginFrom(carol.handle, CAROL_PW, UA_IPHONE, '198.51.100.11')

await runTest('a JSON null body is rejected as a bad password, not a 500', async () => {
  const res = await callRaw({
    url: `${SESSIONS}/revoke`,
    token: carolWeb.accessJwt,
    raw: 'null',
  })
  assert.equal(res.statusCode, 401, JSON.stringify(res.body))
  assert.equal(res.body.error, 'InvalidPassword')
})

await runTest('password guessing from one session cannot block the owner from revoking it', async () => {
  for (let i = 0; i < 10; i++) {
    const r = await call({
      method: 'POST',
      url: `${SESSIONS}/revoke-others`,
      token: carolStolen.accessJwt,
      body: {password: `wrong-${i}`},
    })
    assert.equal(r.statusCode, 401)
  }
  const limited = await call({
    method: 'POST',
    url: `${SESSIONS}/revoke-others`,
    token: carolStolen.accessJwt,
    body: {password: CAROL_PW},
  })
  assert.equal(limited.statusCode, 429)
  const res = await call({
    method: 'POST',
    url: `${SESSIONS}/revoke`,
    token: carolWeb.accessJwt,
    body: {password: CAROL_PW, id: publicId(sidOf(carolStolen.accessJwt))},
  })
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  const after = await call({url: SESSIONS, token: carolStolen.accessJwt})
  assert.equal(after.statusCode, 401)
})

const DAVE_PW = 'dave-hunter2-hunter2'
const dave = makeAccount(store, {
  did: 'did:plc:davesessionstest000000001',
  handle: 'dave.quantzing.com',
  password: DAVE_PW,
})

await runTest('sessions outside the 200-row list are still current and revocable', async () => {
  const daveWeb = await loginFrom(dave.handle, DAVE_PW, UA_CHROME_WIN, '198.51.100.20')
  const currentSid = sidOf(daveWeb.accessJwt)
  const targetSid = 'dave-old-target-session-0001'
  store.createAccountSession({sid: targetSid, did: dave.did, deviceLabel: 'Old'})
  for (let i = 0; i < 205; i++) {
    store.createAccountSession({sid: `dave-bulk-${i}`, did: dave.did, deviceLabel: 'Bulk'})
  }
  const future = Math.floor(Date.now() / 1000) + 3600
  store.db
    .prepare('UPDATE account_sessions SET last_used_at = ? WHERE did = ? AND sid LIKE ?')
    .run(future, dave.did, 'dave-bulk-%')
  store.db
    .prepare('UPDATE account_sessions SET last_used_at = 1 WHERE sid IN (?, ?)')
    .run(currentSid, targetSid)

  const list = await call({url: SESSIONS, token: daveWeb.accessJwt})
  assert.equal(list.statusCode, 200)
  assert.equal(list.body.callerHasSession, true)
  assert.equal(list.body.canRevoke, true)
  assert.ok(list.body.sessions.some(s => s.current))

  const res = await call({
    method: 'POST',
    url: `${SESSIONS}/revoke`,
    token: daveWeb.accessJwt,
    body: {password: DAVE_PW, id: publicId(targetSid)},
  })
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  assert.ok(store.getAccountSession(targetSid).revoked_at != null)
})

const ERIN_PW = 'erin-legacy-replay-5'
const erin = makeAccount(store, {
  did: 'did:plc:erinsessionstest000000001',
  handle: 'erin.quantzing.com',
  password: ERIN_PW,
})
const erinLegacyRefresh = signJwt(store, {
  did: erin.did,
  scope: 'com.atproto.refresh',
  ttlSeconds: 3600,
  tv: 1,
})

await runTest('replaying a legacy refresh token reuses one session and stays revoked', async () => {
  const erinWeb = await loginFrom(erin.handle, ERIN_PW, UA_CHROME_WIN, '198.51.100.30')
  const first = await refresh(erinLegacyRefresh)
  assert.equal(first.statusCode, 200, JSON.stringify(first.body))
  const second = await refresh(erinLegacyRefresh)
  assert.equal(second.statusCode, 200, JSON.stringify(second.body))
  assert.equal(sidOf(first.body.accessJwt), sidOf(second.body.accessJwt))
  const list = await call({url: SESSIONS, token: erinWeb.accessJwt})
  assert.equal(list.body.sessions.length, 2)

  const res = await call({
    method: 'POST',
    url: `${SESSIONS}/revoke`,
    token: erinWeb.accessJwt,
    body: {password: ERIN_PW, id: publicId(sidOf(first.body.accessJwt))},
  })
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  const replay = await refresh(erinLegacyRefresh)
  assert.equal(replay.statusCode, 401, JSON.stringify(replay.body))
})

closeAllStores()
try {
  fs.rmSync(tempDir, {recursive: true, force: true})
} catch {
  // temp cleanup is best effort on Windows
}

console.log(`\n${passCount} passed, ${failCount} failed`)
process.exit(failCount > 0 ? 1 : 0)
