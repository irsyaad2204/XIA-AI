import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAgent, charge } from '../backend/server.mjs'

const keys = { gemini: 'dummy-google', openai: 'dummy-openai' }
const job = (provider, kind = 'code') => ({
  action: 'add',
  kind,
  prompt: 'Tes ringkas',
  provider,
  consent: provider,
})
const fixture = (g) =>
  g
    ? {
        candidates: [
          {
            content: {
              parts: [{ thought: true, text: 'skip' }, { text: 'ringkasan' }],
            },
            finishReason: 'STOP',
          },
        ],
        usageMetadata: { promptTokenCount: 1000, totalTokenCount: 1500 },
      }
    : {
        output: [
          {
            type: 'message',
            content: [{ type: 'output_text', text: 'contoh kode' }],
          },
        ],
        usage: { input_tokens: 1000, output_tokens: 500 },
        status: 'completed',
      }
function setup(t, opts = {}) {
  const a = createAgent({
    keys,
    transport: async () => {
      throw Error('unexpected request')
    },
    ...opts,
  })
  t.after(() => a.close())
  return a
}
test('GPT dan Gemini berjalan tanpa Ollama, memakai kunci masing-masing dan menghitung token', async (t) => {
  const calls = []
  const a = setup(t, {
    transport: async (url, opt) => {
      calls.push([url, opt.headers, JSON.parse(opt.body)])
      return Response.json(fixture(url.includes('googleapis')))
    },
  })
  a.update({ action: 'add', kind: 'personal', prompt: 'privat' })
  a.update(job('openai'))
  a.update(job('gemini', 'study'))
  await a.tick()
  await a.tick()
  const [g, o, l] = a.all()
  assert.equal(g.answer, 'ringkasan')
  assert.equal(o.answer, 'contoh kode')
  assert.equal(l.status, 'queued')
  assert.equal(calls.length, 2)
  assert.equal(calls[0][0], 'https://api.openai.com/v1/responses')
  assert.equal(calls[0][2].model, 'gpt-5.4-mini')
  assert.equal(calls[0][2].store, false)
  assert.equal(calls[0][1].Authorization, 'Bearer ' + keys.openai)
  assert.equal(calls[1][1]['x-goog-api-key'], keys.gemini)
  assert.match(calls[1][0], /gemini-3\.1-flash-lite:generateContent$/)
  assert.equal(calls[1][2].contents[0].parts[0].text, 'Tes ringkas')
  assert.ok(!JSON.stringify(calls).includes('privat'))
  assert.equal(a.state().budget.used, 63 + 21)
  assert.ok(!JSON.stringify(a.state()).includes('dummy-'))
})
test('Kategori pribadi, kunci kosong, dan pengiriman tanpa persetujuan diblokir', (t) => {
  const a = setup(t)
  for (const data of [
    job('openai', 'personal'),
    job('gemini', 'personal'),
    job('other'),
    { ...job('gemini'), consent: 'openai' },
    { ...job('openai'), consent: null },
  ])
    assert.throws(() => a.update(data))
  const b = setup(t, { keys: {} })
  assert.throws(() => b.update(job('openai')))
  a.update({ ...job('openai', 'personal'), delay: -1 })
  const note = a.all()[0]
  assert.equal(note.provider, 'local')
  assert.throws(() =>
    a.update({ ...job('gemini'), action: 'retry', id: note.id }),
  )
})
test('Anggaran dipesan sebelum panggilan, tidak hilang saat tugas dihapus, berganti bulan WIB', async (t) => {
  let calls = 0,
    date = Date.parse('2026-12-31T16:59:59Z')
  const a = setup(t, {
    limit: 240,
    now: () => date,
    transport: async () => {
      calls++
      return Response.json({ error: 'dummy-openai' }, { status: 429 })
    },
  })
  a.update(job('openai'))
  a.update(job('openai'))
  await a.tick()
  await a.tick()
  assert.equal(calls, 1)
  const [blocked, failed] = a.all()
  assert.match(blocked.error, /anggaran/)
  assert.match(failed.error, /429/)
  assert.doesNotMatch(failed.error, /dummy/)
  a.update({ action: 'remove', id: failed.id })
  assert.ok(a.state().budget.used > 0)
  assert.throws(() => a.update(job('openai')))
  date += 1000
  assert.equal(a.state().budget.period, '2027-01')
  assert.equal(a.state().budget.used, 0)
  a.update(job('openai'))
  await a.tick()
  assert.equal(calls, 2)
})
test('Antrean lama tetap lokal setelah migrasi. Pengeluaran bertahan setelah restart.', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'nala3-')),
    path = join(dir, 'old.db')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const db = new DatabaseSync(path)
  db.exec(
    "CREATE TABLE tasks(id TEXT PRIMARY KEY,kind TEXT,prompt TEXT,priority INTEGER,created INTEGER,runAt INTEGER,status TEXT,answer TEXT DEFAULT '',error TEXT DEFAULT ''); INSERT INTO tasks VALUES('old','study','Catatan',0,1,1,'queued','','')",
  )
  db.close()
  const a = createAgent({
    path,
    keys,
    transport: async () => Response.json(fixture(true)),
  })
  assert.equal(a.all()[0].provider, 'local')
  a.update(job('gemini'))
  await a.tick()
  a.close()
  const b = createAgent({ path, keys })
  assert.equal(b.state().budget.used, charge('gemini', 1000, 500))
  b.close()
})
test('Kesalahan penyedia tidak bocor atau dialihkan ke model lain', async (t) => {
  let calls = 0
  const a = setup(t, {
    transport: async () => {
      calls++
      throw Error(keys.gemini)
    },
    ask: async () => {
      calls++
      return 'lokal'
    },
    available: async () => ['qwen3:4b-instruct'],
  })
  await a.check()
  a.update(job('gemini', 'study'))
  await a.tick()
  await a.tick()
  const [err] = a.all()
  assert.equal(calls, 1)
  assert.equal(err.status, 'failed')
  assert.doesNotMatch(err.error, /dummy-google/)
  a.update({ action: 'retry', id: err.id, provider: 'local' })
  await a.tick()
  assert.equal(a.all()[0].answer, 'lokal')
})
