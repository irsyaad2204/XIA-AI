import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createAgent } from '../backend/server.mjs'
import { configuredAuth } from '../backend/auth/firebase-server.mjs'

test('Mode Firebase yang belum lengkap tidak kembali ke mode lokal', async () => {
  assert.equal(await configuredAuth({}), null)
  await assert.rejects(
    configuredAuth({ NALA_AUTH: 'firebase' }),
    /FIREBASE_PROJECT_ID/,
  )
  await assert.rejects(configuredAuth({ NALA_AUTH: 'firebase' }, true), /HTTPS/)
  await assert.rejects(configuredAuth({ NALA_AUTH: 'salah' }))
})
async function start(t, { send = async () => {}, verify } = {}) {
  const firebase = {
    config: { projectId: 'test', appId: 'testapp', apiKey: 'public-test' },
    uid: 'owner',
    send,
    verify:
      verify ||
      (async (token) => ({ uid: token, exp: Date.now() / 1000 + 3600 })),
  }
  const app = createAgent({
    firebase,
    available: async () => ['qwen3:4b-instruct'],
    ask: async () => 'jawaban privat',
  })
  t.after(() => app.close())
  await app.check()
  app.server.listen(0, '127.0.0.1')
  await once(app.server, 'listening')
  const base = 'http://127.0.0.1:' + app.server.address().port
  const req = (body, token = 'owner') =>
    fetch(base + '/api', {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token },
      body: body ? JSON.stringify(body) : undefined,
    })
  return { base, app, req }
}
const reg = {
  action: 'push-on',
  deviceToken: 'mock-android-token-only-1234567890',
}
test('Hanya UID pemilik diterima. Kode terminal dan pengguna lain ditolak.', async (t) => {
  const { app, req, base } = await start(t)
  const info = await (await fetch(base + '/auth-info')).json()
  assert.deepEqual(Object.keys(info).sort(), ['config', 'mode'])
  assert.equal((await req(null, app.token)).status, 401)
  assert.equal((await req(reg, 'other')).status, 401)
  assert.equal((await req()).status, 200)
  assert.equal(app.state().push.registered, false)
})
test('Token kedaluwarsa atau dicabut ditolak', async (t) => {
  const { req } = await start(t, {
    verify: async (token) => {
      if (token === 'revoked') throw Error('revoked')
      return { uid: 'owner', exp: 1 }
    },
  })
  assert.equal((await req(null, 'revoked')).status, 401)
  assert.equal((await req()).status, 401)
})
test('FCM hanya mengirim notifikasi generik setelah opt-in. Token perangkat tidak kembali ke klien.', async (t) => {
  const sent = []
  const { app, req } = await start(t, { send: async (msg) => sent.push(msg) })
  const add = { action: 'add', kind: 'personal', prompt: 'permintaan privat' }
  app.update(add)
  await app.tick()
  assert.equal(sent.length, 0)
  const response = await (await req(reg)).json()
  assert.ok(response.push.registered)
  assert.ok(!JSON.stringify(response).includes(reg.deviceToken))
  app.update(add)
  await app.tick()
  assert.equal(sent.length, 1)
  assert.equal(sent[0].token, reg.deviceToken)
  assert.ok(!JSON.stringify(sent).includes('privat'))
  assert.equal((await req({ action: 'push-test' })).status, 200)
  assert.equal(sent.length, 2)
  await req({ action: 'push-off' })
  app.update(add)
  await app.tick()
  assert.equal(sent.length, 2)
})
test('Token FCM tidak berlaku dibersihkan dan draf tetap tersimpan', async (t) => {
  const { app, req } = await start(t, {
    send: async () => {
      throw Object.assign(Error(), {
        code: 'messaging/registration-token-not-registered',
      })
    },
  })
  await req(reg)
  app.update({ action: 'add', kind: 'personal', prompt: 'test' })
  await app.tick()
  assert.equal(app.all()[0].status, 'review')
  assert.equal(app.state().push.registered, false)
})
