import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import {Readable} from 'node:stream'
import {
  QuantIdTokenError,
  createQuantIdVerifier,
  handleLabelFromClaims,
} from '../quantzing-quantid.mjs'
import {antiBotShield, handleQuantZingPds} from '../quantzing-pds.mjs'
import {closeAllStores, getStore} from '../quantzing-store.mjs'

console.log('Quant ID (QuantMail) verification & linking test suite\n')

let passCount = 0
let failCount = 0

async function runTest(name, fn) {
  // Signup velocity buckets are per IP; isolate them per test.
  antiBotShield.reset()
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

const CLIENT_ID = 'quantzing'
const NOW = () => Math.floor(Date.now() / 1000)
const b64url = buf => Buffer.from(buf).toString('base64url')

function makeKey() {
  const {publicKey, privateKey} = crypto.generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  })
  const jwk = {...publicKey.export({format: 'jwk'})}
  return {publicKey, privateKey, jwk}
}

const goodKey = makeKey()
const otherKey = makeKey()
const SIGNING_JWK = {...goodKey.jwk, kid: 'test-key', use: 'sig', alg: 'ES256'}

function signToken(claims, {header = {}, key = goodKey.privateKey} = {}) {
  const headerObj = {alg: 'ES256', typ: 'JWT', kid: 'test-key', ...header}
  const head = b64url(JSON.stringify(headerObj))
  const body = b64url(JSON.stringify(claims))
  const signingInput = `${head}.${body}`
  const sig = crypto.sign('sha256', Buffer.from(signingInput), {
    key,
    dsaEncoding: 'ieee-p1363',
  })
  return `${signingInput}.${b64url(sig)}`
}

function baseClaims(overrides = {}) {
  return {
    iss: 'https://id.quantmail.in/oidc',
    sub: 'qm-sub-123',
    aud: CLIENT_ID,
    exp: NOW() + 300,
    iat: NOW(),
    nonce: 'nonce-abc',
    email: 'alice@quantmail.in',
    email_verified: true,
    name: 'Alice Example',
    preferred_username: 'alice',
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// Verifier unit tests (injected discovery/JWKS fetch, no network)
// ---------------------------------------------------------------------------

const ISSUER = 'https://id.quantmail.in/oidc'

function fakeFetchFor({issuer = ISSUER, jwks = {keys: [SIGNING_JWK]}} = {}) {
  return async url => {
    if (String(url).endsWith('/.well-known/openid-configuration')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          issuer,
          authorization_endpoint: `${issuer}/auth`,
          token_endpoint: `${issuer}/token`,
          jwks_uri: `${issuer}/jwks`,
        }),
      }
    }
    return {ok: true, status: 200, json: async () => jwks}
  }
}

function verifier(overrides = {}) {
  return createQuantIdVerifier({
    issuer: ISSUER,
    clientId: CLIENT_ID,
    fetchImpl: fakeFetchFor(overrides.fetch),
    ...overrides.options,
  })
}

async function expectCode(fn, code) {
  let caught = null
  try {
    await fn()
  } catch (err) {
    caught = err
  }
  assert.ok(caught, `expected a ${code} error but none was thrown`)
  assert.ok(
    caught instanceof QuantIdTokenError,
    `expected QuantIdTokenError, got ${caught && caught.name}`,
  )
  assert.equal(caught.code, code, `expected ${code}, got ${caught.code}`)
}

await runTest('accepts a valid ES256 id_token and returns trusted claims', async () => {
  const v = verifier()
  const token = signToken(baseClaims())
  const claims = await v.verifyIdToken(token, {nonce: 'nonce-abc'})
  assert.equal(claims.sub, 'qm-sub-123')
  assert.equal(claims.email, 'alice@quantmail.in')
  assert.equal(claims.emailVerified, true)
  assert.equal(claims.preferredUsername, 'alice')
})

await runTest('rejects a wrong issuer', async () => {
  const v = verifier()
  const token = signToken(baseClaims({iss: 'https://evil.example/oidc'}))
  await expectCode(() => v.verifyIdToken(token, {nonce: 'nonce-abc'}), 'invalid_issuer')
})

await runTest('rejects a wrong audience', async () => {
  const v = verifier()
  const token = signToken(baseClaims({aud: 'someone-else'}))
  await expectCode(
    () => v.verifyIdToken(token, {nonce: 'nonce-abc'}),
    'invalid_audience',
  )
})

await runTest('rejects an expired token', async () => {
  const v = verifier()
  const token = signToken(baseClaims({exp: NOW() - 3600}))
  await expectCode(() => v.verifyIdToken(token, {nonce: 'nonce-abc'}), 'token_expired')
})

await runTest('rejects a bad signature (signed by another key)', async () => {
  const v = verifier()
  const token = signToken(baseClaims(), {key: otherKey.privateKey})
  await expectCode(
    () => v.verifyIdToken(token, {nonce: 'nonce-abc'}),
    'invalid_signature',
  )
})

await runTest('rejects a tampered payload', async () => {
  const v = verifier()
  const token = signToken(baseClaims())
  const [h, , s] = token.split('.')
  const tampered = b64url(JSON.stringify(baseClaims({sub: 'attacker'})))
  await expectCode(
    () => v.verifyIdToken(`${h}.${tampered}.${s}`, {nonce: 'nonce-abc'}),
    'invalid_signature',
  )
})

await runTest('checks the signature before any claim', async () => {
  const v = verifier()
  // Every claim is wrong too; a forged token must not learn which one.
  const token = signToken(
    baseClaims({
      iss: 'https://evil.example/oidc',
      aud: 'someone-else',
      exp: NOW() - 3600,
      iat: NOW() - 7200,
      nonce: 'wrong',
      email_verified: false,
    }),
    {key: otherKey.privateKey},
  )
  await expectCode(
    () => v.verifyIdToken(token, {nonce: 'nonce-abc'}),
    'invalid_signature',
  )
})

await runTest('rejects a non-ES256 algorithm', async () => {
  const v = verifier()
  const token = signToken(baseClaims(), {header: {alg: 'HS256'}})
  await expectCode(
    () => v.verifyIdToken(token, {nonce: 'nonce-abc'}),
    'unsupported_alg',
  )
})

await runTest('rejects a nonce mismatch', async () => {
  const v = verifier()
  const token = signToken(baseClaims({nonce: 'other-nonce'}))
  await expectCode(
    () => v.verifyIdToken(token, {nonce: 'nonce-abc'}),
    'nonce_mismatch',
  )
})

await runTest('requires a nonce for the app flow', async () => {
  const v = verifier()
  const token = signToken(baseClaims())
  await expectCode(() => v.verifyIdToken(token, {}), 'nonce_required')
})

await runTest('requires an issued-at time', async () => {
  const v = verifier()
  const claims = baseClaims()
  delete claims.iat
  await expectCode(
    () => v.verifyIdToken(signToken(claims), {nonce: 'nonce-abc'}),
    'iat_required',
  )
})

await runTest('rejects a token issued too long ago', async () => {
  const v = verifier()
  const token = signToken(baseClaims({iat: NOW() - 3600, exp: NOW() + 300}))
  await expectCode(
    () => v.verifyIdToken(token, {nonce: 'nonce-abc'}),
    'token_too_old',
  )
})

await runTest('rejects an unverified email', async () => {
  const v = verifier()
  const token = signToken(baseClaims({email_verified: false}))
  await expectCode(
    () => v.verifyIdToken(token, {nonce: 'nonce-abc'}),
    'email_unverified',
  )
})

await runTest('rejects an unknown signing key', async () => {
  const v = verifier()
  const token = signToken(baseClaims(), {header: {kid: 'unknown-kid'}})
  await expectCode(() => v.verifyIdToken(token, {nonce: 'nonce-abc'}), 'unknown_key')
})

await runTest('rejects a discovery document from a different issuer', async () => {
  const v = verifier({fetch: {issuer: 'https://evil.example/oidc'}})
  const token = signToken(baseClaims())
  await expectCode(
    () => v.verifyIdToken(token, {nonce: 'nonce-abc'}),
    'issuer_mismatch',
  )
})

await runTest('derives handle candidates from claims without dots', () => {
  assert.equal(handleLabelFromClaims({preferred_username: 'Alice.Ex'}), 'alice-ex')
  assert.equal(handleLabelFromClaims({email: 'bob@quantmail.in'}), 'bob')
  assert.equal(handleLabelFromClaims({}), 'quantmail')
})

// ---------------------------------------------------------------------------
// Endpoint tests (real PDS handler, local discovery/JWKS fixture)
// ---------------------------------------------------------------------------

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quantzing-quantid-'))
const fixture = http.createServer((req, res) => {
  const base = `http://127.0.0.1:${fixture.address().port}/oidc`
  if (req.url.startsWith('/oidc/.well-known/openid-configuration')) {
    res.writeHead(200, {'content-type': 'application/json'})
    res.end(
      JSON.stringify({
        issuer: base,
        authorization_endpoint: `${base}/auth`,
        token_endpoint: `${base}/token`,
        jwks_uri: `${base}/jwks`,
      }),
    )
    return
  }
  if (req.url.startsWith('/oidc/jwks')) {
    res.writeHead(200, {'content-type': 'application/json'})
    res.end(JSON.stringify({keys: [SIGNING_JWK]}))
    return
  }
  res.writeHead(404)
  res.end()
})
await new Promise(resolve => fixture.listen(0, '127.0.0.1', resolve))
const FIXTURE_ISSUER = `http://127.0.0.1:${fixture.address().port}/oidc`

process.env.QUANTID_ISSUER = FIXTURE_ISSUER
process.env.QUANTID_CLIENT_ID = CLIENT_ID
process.env.QUANTZING_DATA_DIR = tempDir

const store = getStore(tempDir)

function createMockReq({method = 'GET', url = '/', headers = {}, body = null, ip}) {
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

async function call({method = 'POST', url, token, body, ip = '198.51.100.50'}) {
  const headers = {}
  if (token) headers.authorization = `Bearer ${token}`
  const req = createMockReq({method, url, headers, body, ip})
  const res = createMockRes()
  const handled = await handleQuantZingPds(req, res)
  assert.equal(handled, true, `handler must handle ${method} ${url}`)
  return res
}

const AUTH = '/api/quantzing/auth/quantid'
const LINK = '/api/quantzing/auth/quantid/link'
const START = '/api/quantzing/auth/quantid/start'

function fixtureToken(overrides = {}, nonce = 'nonce-abc') {
  return signToken(
    baseClaims({
      iss: FIXTURE_ISSUER,
      nonce,
      ...overrides,
    }),
  )
}

async function startTxn(ip) {
  const res = await call({url: START, body: {}, ip})
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  assert.ok(res.body.txn && res.body.nonce, 'start must return txn and nonce')
  return {txn: res.body.txn, nonce: res.body.nonce}
}

// Full exchange: fresh server txn, token minted with its nonce, then POST.
async function exchange({url = AUTH, claims = {}, token, ip} = {}) {
  const {txn, nonce} = await startTxn(ip)
  return call({
    url,
    token,
    ip,
    body: {id_token: fixtureToken(claims, nonce), nonce, txn},
  })
}

await runTest('first QuantMail sign-in creates an account and a link', async () => {
  const res = await exchange({
    claims: {sub: 'sub-create-1', preferred_username: 'newcomer'},
  })
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  assert.equal(res.body.created, true)
  assert.ok(res.body.accessJwt && res.body.refreshJwt)
  assert.equal(res.body.handle, 'newcomer.quantzing.com')
  const link = store.getQuantIdLink(FIXTURE_ISSUER, 'sub-create-1')
  assert.ok(link, 'link row must be stored')
  assert.equal(link.did, res.body.did)
})

await runTest('a returning QuantMail user resolves to the same account', async () => {
  const res = await exchange({claims: {sub: 'sub-create-1'}})
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  assert.equal(res.body.created, false)
  assert.equal(res.body.handle, 'newcomer.quantzing.com')
  assert.equal(
    res.body.did,
    store.getQuantIdLink(FIXTURE_ISSUER, 'sub-create-1').did,
  )
})

await runTest('a handle collision resolves safely without linking', async () => {
  const salt = crypto.randomBytes(16).toString('hex')
  store.upsertAccount({
    did: 'did:plc:existingalice0000000001',
    handle: 'alice.quantzing.com',
    email: 'alice-other@quantzing.com',
    passwordSalt: salt,
    passwordHash: crypto.scryptSync('pw', salt, 64).toString('hex'),
    status: 'active',
    role: 'user',
  })
  const res = await exchange({
    claims: {sub: 'sub-alice', preferred_username: 'alice'},
  })
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  assert.equal(res.body.created, true)
  assert.equal(res.body.handle, 'alice2.quantzing.com')
  assert.notEqual(res.body.did, 'did:plc:existingalice0000000001')
})

await runTest('never links by email: a matching email is not adopted', async () => {
  const salt = crypto.randomBytes(16).toString('hex')
  const existing = store.upsertAccount({
    did: 'did:plc:existingemail000000001',
    handle: 'emailowner.quantzing.com',
    email: 'shared@quantmail.in',
    passwordSalt: salt,
    passwordHash: crypto.scryptSync('pw', salt, 64).toString('hex'),
    status: 'active',
    role: 'user',
  })
  const res = await exchange({
    claims: {
      sub: 'sub-email',
      email: 'shared@quantmail.in',
      preferred_username: 'emailer',
    },
  })
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  assert.equal(res.body.created, true)
  assert.notEqual(res.body.did, existing.did)
  assert.equal(res.body.email, null, 'duplicate email must not be stored')
  assert.equal(store.getQuantIdLinkByDid(existing.did), null)
  assert.equal(store.getQuantIdLink(FIXTURE_ISSUER, 'sub-email').did, res.body.did)
})

async function createSessionAccount({did, handle, password, email}) {
  const salt = crypto.randomBytes(16).toString('hex')
  store.upsertAccount({
    did,
    handle,
    email,
    passwordSalt: salt,
    passwordHash: crypto.scryptSync(password, salt, 64).toString('hex'),
    status: 'active',
    role: 'user',
    emailConfirmed: true,
  })
  const login = await call({
    url: '/xrpc/com.atproto.server.createSession',
    body: {identifier: handle, password},
    ip: '198.51.100.60',
  })
  assert.equal(login.statusCode, 200, JSON.stringify(login.body))
  return login.body
}

const linker = await createSessionAccount({
  did: 'did:plc:linkeraccount0000000001',
  handle: 'linker.quantzing.com',
  password: 'linker-password-1',
  email: 'linker@quantzing.com',
})

await runTest('a signed-in user can link QuantMail to their account', async () => {
  const res = await exchange({
    url: LINK,
    token: linker.accessJwt,
    claims: {sub: 'sub-link-1', email: 'linker@quantmail.in'},
  })
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  assert.equal(res.body.linked, true)
  assert.equal(store.getQuantIdLink(FIXTURE_ISSUER, 'sub-link-1').did, linker.did)
})

await runTest('a linked identity signs in to the linked account', async () => {
  const res = await exchange({claims: {sub: 'sub-link-1'}})
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  assert.equal(res.body.did, linker.did)
  assert.equal(res.body.handle, 'linker.quantzing.com')
})

await runTest('linking an already-linked QuantMail identity to another account is refused', async () => {
  const other = await createSessionAccount({
    did: 'did:plc:otheraccount00000000001',
    handle: 'otheruser.quantzing.com',
    password: 'other-password-1',
    email: 'other@quantzing.com',
  })
  const res = await exchange({
    url: LINK,
    token: other.accessJwt,
    claims: {sub: 'sub-link-1'},
  })
  assert.equal(res.statusCode, 409, JSON.stringify(res.body))
  assert.equal(res.body.error, 'QuantIdAlreadyLinked')
})

await runTest('unauthenticated link attempts are rejected', async () => {
  const res = await exchange({url: LINK, claims: {sub: 'sub-link-1'}})
  assert.equal(res.statusCode, 401)
})

await runTest('the endpoint rejects a bad nonce and a bad signature', async () => {
  const t1 = await startTxn()
  const wrongNonce = await call({
    url: AUTH,
    body: {
      id_token: fixtureToken({sub: 'sub-n'}, 'nope'),
      nonce: t1.nonce,
      txn: t1.txn,
    },
  })
  assert.equal(wrongNonce.statusCode, 401)
  assert.equal(wrongNonce.body.code, 'nonce_mismatch')

  const t2 = await startTxn()
  const badSig = await call({
    url: AUTH,
    body: {
      id_token: signToken(
        baseClaims({iss: FIXTURE_ISSUER, sub: 'sub-s', nonce: t2.nonce}),
        {key: otherKey.privateKey},
      ),
      nonce: t2.nonce,
      txn: t2.txn,
    },
  })
  assert.equal(badSig.statusCode, 401)
  assert.equal(badSig.body.code, 'invalid_signature')
})

await runTest('an exchange without a login transaction is refused', async () => {
  const res = await call({
    url: AUTH,
    body: {id_token: fixtureToken({sub: 'sub-notxn'}), nonce: 'nonce-abc'},
  })
  assert.equal(res.statusCode, 400, JSON.stringify(res.body))
  assert.equal(res.body.code, 'txn_required')
  assert.equal(store.getQuantIdLink(FIXTURE_ISSUER, 'sub-notxn'), null)
})

await runTest('an unknown login transaction is refused', async () => {
  const res = await call({
    url: AUTH,
    body: {
      id_token: fixtureToken({sub: 'sub-unknown-txn'}, 'made-up-nonce'),
      nonce: 'made-up-nonce',
      txn: 'made-up-txn',
    },
  })
  assert.equal(res.statusCode, 401, JSON.stringify(res.body))
  assert.equal(res.body.code, 'txn_invalid')
  assert.equal(store.getQuantIdLink(FIXTURE_ISSUER, 'sub-unknown-txn'), null)
})

await runTest('a captured id_token cannot be replayed with its txn', async () => {
  const {txn, nonce} = await startTxn()
  const body = {
    id_token: fixtureToken({sub: 'sub-replay-1'}, nonce),
    nonce,
    txn,
  }
  const first = await call({url: AUTH, body})
  assert.equal(first.statusCode, 200, JSON.stringify(first.body))
  const second = await call({url: AUTH, body})
  assert.equal(second.statusCode, 401, JSON.stringify(second.body))
  assert.equal(second.body.code, 'txn_invalid')
  assert.equal(second.body.accessJwt, undefined)
})

await runTest('the same id_token is refused under a second txn', async () => {
  // Two txns that share a nonce can only be made directly in the store; this
  // isolates the token replay cache from the txn check.
  store.createQuantIdLoginTxn({txn: 'replay-txn-a', nonce: 'shared-nonce'})
  store.createQuantIdLoginTxn({txn: 'replay-txn-b', nonce: 'shared-nonce'})
  const idToken = fixtureToken(
    {sub: 'sub-replay-2', jti: 'jti-replay-2'},
    'shared-nonce',
  )
  const first = await call({
    url: AUTH,
    body: {id_token: idToken, nonce: 'shared-nonce', txn: 'replay-txn-a'},
  })
  assert.equal(first.statusCode, 200, JSON.stringify(first.body))
  const second = await call({
    url: AUTH,
    body: {id_token: idToken, nonce: 'shared-nonce', txn: 'replay-txn-b'},
  })
  assert.equal(second.statusCode, 401, JSON.stringify(second.body))
  assert.equal(second.body.code, 'token_replayed')
})

await runTest('an expired login transaction is refused', async () => {
  store.createQuantIdLoginTxn({txn: 'expired-txn', nonce: 'expired-nonce'})
  store.db
    .prepare('UPDATE quantid_login_txns SET expires_at = ? WHERE txn = ?')
    .run(NOW() - 1, 'expired-txn')
  const res = await call({
    url: AUTH,
    body: {
      id_token: fixtureToken({sub: 'sub-expired-txn'}, 'expired-nonce'),
      nonce: 'expired-nonce',
      txn: 'expired-txn',
    },
  })
  assert.equal(res.statusCode, 401, JSON.stringify(res.body))
  assert.equal(res.body.code, 'txn_invalid')
  assert.equal(store.getQuantIdLink(FIXTURE_ISSUER, 'sub-expired-txn'), null)
})

await runTest('the store keeps only a hash of the login nonce', async () => {
  const {txn, nonce} = await startTxn()
  const row = store.db
    .prepare('SELECT nonce_hash FROM quantid_login_txns WHERE txn = ?')
    .get(txn)
  assert.ok(row, 'txn row must exist')
  assert.notEqual(row.nonce_hash, nonce)
  assert.equal(
    row.nonce_hash,
    crypto.createHash('sha256').update(nonce).digest('hex'),
  )
})

await runTest('an auto-created account never claims a configured admin handle', async () => {
  const previous = process.env.QUANTZING_ADMIN_HANDLES
  process.env.QUANTZING_ADMIN_HANDLES = 'bossman, @chief.quantzing.com'
  try {
    const res = await exchange({
      claims: {sub: 'sub-admin-grab', preferred_username: 'bossman'},
    })
    assert.equal(res.statusCode, 200, JSON.stringify(res.body))
    assert.equal(res.body.created, true)
    assert.equal(res.body.handle, 'bossman2.quantzing.com')
    const account = store.findAccount('bossman2.quantzing.com')
    assert.ok(account, 'account must exist')
    assert.equal(account.role, 'user')
    assert.equal(account.department || '', '')
    assert.equal(store.findAccount('bossman.quantzing.com'), null)

    const second = await exchange({
      claims: {sub: 'sub-admin-grab-2', preferred_username: 'chief'},
    })
    assert.equal(second.statusCode, 200, JSON.stringify(second.body))
    assert.equal(second.body.handle, 'chief2.quantzing.com')
    assert.equal(store.findAccount('chief2.quantzing.com').role, 'user')
  } finally {
    if (previous === undefined) delete process.env.QUANTZING_ADMIN_HANDLES
    else process.env.QUANTZING_ADMIN_HANDLES = previous
  }
})

await runTest('concurrent first sign-ins for one sub create exactly one account', async () => {
  const before = store.db.prepare('SELECT COUNT(*) AS n FROM accounts').get().n
  const results = await Promise.all([
    exchange({claims: {sub: 'sub-race-1', preferred_username: 'racer'}, ip: '198.51.100.71'}),
    exchange({claims: {sub: 'sub-race-1', preferred_username: 'racer'}, ip: '198.51.100.72'}),
    exchange({claims: {sub: 'sub-race-1', preferred_username: 'racer'}, ip: '198.51.100.73'}),
  ])
  for (const r of results) {
    assert.equal(r.statusCode, 200, JSON.stringify(r.body))
  }
  const dids = new Set(results.map(r => r.body.did))
  assert.equal(dids.size, 1, 'all racers must land on the same account')
  assert.equal(results.filter(r => r.body.created === true).length, 1)
  const after = store.db.prepare('SELECT COUNT(*) AS n FROM accounts').get().n
  assert.equal(after - before, 1, 'exactly one account must be created')
  assert.equal(store.getQuantIdLink(FIXTURE_ISSUER, 'sub-race-1').did, [...dids][0])
})

await runTest('the store never re-points an existing link to another account', async () => {
  const original = store.getQuantIdLink(FIXTURE_ISSUER, 'sub-race-1')
  assert.ok(original)
  assert.throws(
    () =>
      store.upsertQuantIdLink({
        issuer: FIXTURE_ISSUER,
        sub: 'sub-race-1',
        did: 'did:plc:attacker00000000000001',
      }),
    err => err.quantIdConflict === 'QuantIdAlreadyLinked',
  )
  assert.equal(store.getQuantIdLink(FIXTURE_ISSUER, 'sub-race-1').did, original.did)
})

await runTest('the store refuses a second link for an already-linked account', async () => {
  const original = store.getQuantIdLink(FIXTURE_ISSUER, 'sub-race-1')
  assert.throws(
    () =>
      store.upsertQuantIdLink({
        issuer: FIXTURE_ISSUER,
        sub: 'sub-race-other',
        did: original.did,
      }),
    err => err.quantIdConflict === 'AccountAlreadyLinked',
  )
  assert.equal(store.getQuantIdLink(FIXTURE_ISSUER, 'sub-race-other'), null)
})

await runTest('auto-create shares the per-IP signup limit; returning users are not limited', async () => {
  const ip = '203.0.113.231'
  for (let i = 1; i <= 3; i++) {
    const res = await exchange({claims: {sub: `sub-signup-${i}`}, ip})
    assert.equal(res.statusCode, 200, JSON.stringify(res.body))
    assert.equal(res.body.created, true)
  }
  const blocked = await exchange({claims: {sub: 'sub-signup-4'}, ip})
  assert.equal(blocked.statusCode, 429, JSON.stringify(blocked.body))
  assert.equal(blocked.body.error, 'RateLimitExceeded')
  assert.equal(store.getQuantIdLink(FIXTURE_ISSUER, 'sub-signup-4'), null)
  const returning = await exchange({claims: {sub: 'sub-signup-1'}, ip})
  assert.equal(returning.statusCode, 200, JSON.stringify(returning.body))
  assert.equal(returning.body.created, false)
})

await runTest('exhausted numbered handles fall back to a validated random suffix', async () => {
  const salt = crypto.randomBytes(16).toString('hex')
  const passwordHash = crypto.scryptSync('pw', salt, 64).toString('hex')
  for (let i = 1; i <= 50; i++) {
    const suffix = i === 1 ? '' : String(i)
    store.upsertAccount({
      did: `did:plc:crowded${String(i).padStart(17, '0')}`,
      handle: `crowded${suffix}.quantzing.com`,
      passwordSalt: salt,
      passwordHash,
      status: 'active',
      role: 'user',
    })
  }
  const res = await exchange({
    claims: {sub: 'sub-crowded', preferred_username: 'crowded'},
    ip: '203.0.113.241',
  })
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  assert.equal(res.body.created, true)
  assert.match(res.body.handle, /^crowded-[0-9a-f]{6}\.quantzing\.com$/)
})

await runTest('the endpoint is rate limited', async () => {
  process.env.QUANTZING_RATE_LIMIT_QUANTID_MAX = '2'
  const ip = '203.0.113.221'
  const first = await exchange({claims: {sub: 'sub-rate'}, ip})
  const second = await exchange({claims: {sub: 'sub-rate'}, ip})
  const third = await exchange({claims: {sub: 'sub-rate'}, ip})
  assert.equal(first.statusCode, 200, JSON.stringify(first.body))
  assert.equal(second.statusCode, 200, JSON.stringify(second.body))
  assert.equal(third.statusCode, 429, JSON.stringify(third.body))
  assert.equal(third.body.error, 'RateLimitExceeded')
  delete process.env.QUANTZING_RATE_LIMIT_QUANTID_MAX
})

fixture.close()
closeAllStores()
try {
  fs.rmSync(tempDir, {recursive: true, force: true})
} catch {
  // best effort on Windows
}

console.log(`\n${passCount} passed, ${failCount} failed`)
process.exit(failCount > 0 ? 1 : 0)
