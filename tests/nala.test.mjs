import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAgent } from '../backend/server.mjs'
const add = { action: 'add', kind: 'study', prompt: 'Jelaskan pengujian.' }
const mock = {
  available: async () => ['qwen3:4b-instruct'],
  ask: async (t) => 'draf ' + t.prompt,
}

test('Server melindungi data dan menolak permintaan lintas asal', async (t) => {
  const a = createAgent(mock)
  t.after(() => a.close())
  a.server.listen(0, '127.0.0.1')
  await once(a.server, 'listening')
  const url = 'http://127.0.0.1:' + a.server.address().port + '/api'
  const headers = { Authorization: 'Bearer ' + a.token }
  assert.equal((await fetch(url)).status, 401)
  assert.equal(
    (
      await fetch(url, {
        headers: { ...headers, Origin: 'https://example.org' },
      })
    ).status,
    403,
  )
  const save = await fetch(url, {
    headers,
    method: 'POST',
    body: JSON.stringify(add),
  })
  assert.equal((await save.json()).tasks.length, 1)
  assert.equal(
    (await (await fetch(url, { headers })).json()).tasks[0].prompt,
    add.prompt,
  )
})
test('Tanpa model, antrean menunggu. Jadwal dan prioritas dipatuhi saat aktif.', async (t) => {
  let clock = 500
  let online = false
  const a = createAgent({
    ...mock,
    now: () => clock,
    available: async () => (online ? ['qwen3:4b-instruct'] : []),
  })
  t.after(() => a.close())
  a.update(add)
  a.update({ ...add, priority: true, kind: 'code' })
  a.update({ ...add, priority: true, kind: 'personal', delay: 15 })
  await a.check()
  await a.tick()
  assert.ok(a.all().every((x) => x.status === 'queued'))
  online = true
  await a.check()
  await Promise.all([a.tick(), a.tick()])
  assert.deepEqual(
    a.all().map((x) => x.status),
    ['queued', 'review', 'queued'],
  )
  await a.tick()
  await a.tick()
  assert.equal(a.all()[0].status, 'queued')
  clock += 900000
  await a.tick()
  assert.ok(a.all().every((x) => x.status === 'review'))
})
test('Catatan dapat ditinjau, ditutup, dibuka dan dihapus', async (t) => {
  const a = createAgent(mock)
  t.after(() => a.close())
  a.update({ ...add, delay: -1 })
  const act = (action) => a.update({ action, id: a.all()[0].id })
  act('done')
  act('reopen')
  act('retry')
  act('stop')
  act('retry')
  await a.check()
  await a.tick()
  assert.equal(a.all()[0].answer, 'draf ' + add.prompt)
  act('done')
  act('reopen')
  assert.equal(a.all()[0].status, 'review')
  act('remove')
  assert.equal(a.all().length, 0)
})
test('Kesalahan model tidak menghapus tugas. Pengguna dapat mencoba lagi.', async (t) => {
  const a = createAgent({
    ...mock,
    ask: async () => {
      throw Error('timeout')
    },
  })
  t.after(() => a.close())
  a.update(add)
  await a.check()
  await a.tick()
  const [task] = a.all()
  assert.equal(task.status, 'failed')
  a.update({ action: 'retry', id: task.id })
  assert.equal(a.all()[0].status, 'queued')
})
test('SQLite mempertahankan antrean setelah restart dan menolak masukan tidak valid', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'nala-'))
  const path = join(dir, 'test.sqlite')
  const a = createAgent({ path })
  a.update(add)
  a.close()
  const b = createAgent({ path })
  t.after(() => {
    b.close()
    rmSync(dir, { recursive: true })
  })
  assert.equal(b.all()[0].prompt, add.prompt)
  for (const data of [
    { kind: 'bad' },
    { prompt: ' ' },
    { prompt: 'a'.repeat(6001) },
    { delay: 3 },
  ]) {
    assert.throws(() => b.update({ ...add, ...data }))
  }
  assert.throws(() => b.update({ action: 'done', id: b.all()[0].id }))
})
