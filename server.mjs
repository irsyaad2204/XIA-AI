import { configuredAuth, createIdentity } from './firebase-server.mjs'
import http from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFile, mkdir } from 'node:fs/promises'
import { resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir, networkInterfaces } from 'node:os'

const roles = {
  code: 'Tinjau kode atau log yang tersedia. Jelaskan penyebab yang mungkin, berikan contoh perbaikan minimal dan langkah pengujian. Jangan mengaku menjalankan kode.',
  study:
    'Bantu belajar dan meneliti. Bedakan bukti dari asumsi. Gunakan hanya sumber yang diberikan. Jangan membuat kutipan, DOI, data, atau hasil eksperimen. Tandai apa yang perlu diverifikasi.',
  personal:
    'Buat draf pesan atau rencana praktis. Jangan mengarang identitas atau janji. Untuk draf pesan, langsung tulis isi yang siap disalin tanpa judul, keterangan, atau pengulangan instruksi. Jika nama belum ada, gunakan sapaan umum. Jangan mengaku telah mengirim apa pun.',
}
const cloudModels = {
  openai: { name: 'gpt-5.4-mini', input: 0.75, output: 4.5 },
  gemini: { name: 'gemini-3.1-flash-lite', input: 0.25, output: 1.5 },
}
const outputLimit = 1800
const rupiahPerDollar = 21000 // Asumsi perencanaan, bukan kurs bank.
const monthOf = (ms) => new Date(ms + 7 * 3600000).toISOString().slice(0, 7)
export function charge(provider, input, output) {
  const p = cloudModels[provider]
  return Math.ceil(
    ((input * p.input + output * p.output) * rupiahPerDollar) / 1e6,
  )
}
function instruction(job) {
  return (
    'Kamu Nala, asisten pribadi. Jawab langsung dalam bahasa Indonesia kecuali diminta lain. Kamu hanya mengolah teks. Kamu tidak memiliki akses ke internet, file, shell, atau akun. ' +
    roles[job.kind]
  )
}
function holdFor(task) {
  return charge(
    task.provider,
    Buffer.byteLength(instruction(task) + task.prompt, 'utf8') + 1024,
    outputLimit,
  )
}
class PublicError extends Error {}
async function cloudReply(job, key, transport) {
  const g = job.provider === 'gemini',
    model = cloudModels[job.provider].name
  const url = g
    ? 'https://generativelanguage.googleapis.com/v1beta/models/' +
      model +
      ':generateContent'
    : 'https://api.openai.com/v1/responses'
  const headers = g
    ? { 'x-goog-api-key': key }
    : { Authorization: 'Bearer ' + key }
  const body = g
    ? {
        systemInstruction: { parts: [{ text: instruction(job) }] },
        contents: [{ role: 'user', parts: [{ text: job.prompt }] }],
        generationConfig: { maxOutputTokens: outputLimit },
      }
    : {
        model,
        store: false,
        instructions: instruction(job),
        input: job.prompt,
        max_output_tokens: outputLimit,
      }
  const res = await transport(url, {
    method: 'POST',
    redirect: 'error',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120000),
  })
  if (!res.ok) {
    const tip = [401, 403].includes(res.status)
      ? 'Periksa kunci dan izin model.'
      : res.status === 429
        ? 'Periksa kuota atau coba lagi nanti.'
        : 'Periksa akses model dan status layanan.'
    throw new PublicError('HTTP ' + res.status + '. ' + tip)
  }
  const data = await res.json()
  const candidate = data.candidates?.[0]
  const parts = g
    ? candidate?.content?.parts
    : data.output
        ?.filter((x) => x.type === 'message')
        .flatMap((x) => x.content || [])
  const text = parts
    ?.filter((x) => (g ? !x.thought : x.type === 'output_text'))
    .map((x) => x.text)
    .join('\n')
    .trim()
  if (!text)
    throw new PublicError(
      'Penyedia tidak mengembalikan draf teks. Periksa permintaanmu.',
    )
  const truncated = g
    ? candidate.finishReason === 'MAX_TOKENS'
    : data.status === 'incomplete'
  const input = g
    ? data.usageMetadata?.promptTokenCount
    : data.usage?.input_tokens
  const output = g
    ? data.usageMetadata?.totalTokenCount - input
    : data.usage?.output_tokens
  const cost =
    Number.isSafeInteger(input) &&
    input > 0 &&
    Number.isSafeInteger(output) &&
    output > 0
      ? charge(job.provider, input, output)
      : holdFor(job)
  return {
    answer:
      text +
      (truncated
        ? '\n\n[Jawaban terpotong. Pecah tugas menjadi bagian lebih kecil.]'
        : ''),
    cost,
  }
}
const base = 'http://127.0.0.1:11434/api/'
async function models() {
  const r = await fetch(base + 'tags', {
    signal: AbortSignal.timeout(3000),
    redirect: 'error',
  })
  return (await r.json()).models
    .filter((m) => !m.remote_host && !m.remote_model)
    .map((m) => m.name)
}
export async function generate(job, model) {
  const body = {
    model,
    stream: false,
    options: { num_ctx: 8192, num_predict: 1800 },
    messages: [
      {
        role: 'system',
        content: instruction(job),
      },
      { role: 'user', content: job.prompt },
    ],
  }
  const r = await fetch(base + 'chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(300000),
    redirect: 'error',
  })
  if (!r.ok) throw Error('model')
  const out = await r.json()
  const answer = out.message?.content?.trim()
  if (!answer) throw Error('empty')
  return (
    answer +
    (out.done_reason === 'length'
      ? '\n\n[Jawaban terpotong. Pecah tugas menjadi bagian lebih kecil.]'
      : '')
  )
}
function fail(msg, status = 400) {
  throw Object.assign(Error(msg), { status })
}

export function createAgent({
  path = ':memory:',
  model = 'qwen3:4b-instruct',
  ask = generate,
  available = models,
  token = randomBytes(12).toString('hex'),
  now = Date.now,
  firebase = null,
  keys = {},
  transport = fetch,
  limit = 80000,
} = {}) {
  if (!/^[a-z0-9_.-]+:[a-z0-9_.-]+$/i.test(model) || /cloud/i.test(model))
    throw Error('Pilih model lokal, misalnya qwen3:4b-instruct')
  const db = new DatabaseSync(path)
  const identity = createIdentity(db, firebase, token, now)
  db.exec(`CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY,kind TEXT,prompt TEXT,priority INTEGER,created INTEGER,runAt INTEGER,status TEXT,answer TEXT DEFAULT '',error TEXT DEFAULT '');
    UPDATE tasks SET status='failed', error='Server terhenti. Pilih Coba lagi.' WHERE status='running'`)
  // Tugas yang sudah ada tetap lokal, termasuk setelah server dimulai ulang.
  if (
    !db
      .prepare('PRAGMA table_info(tasks)')
      .all()
      .some((x) => x.name === 'provider')
  ) {
    db.exec(
      "ALTER TABLE tasks ADD COLUMN provider TEXT NOT NULL DEFAULT 'local'",
    )
  }
  db.exec(
    'CREATE TABLE IF NOT EXISTS costs(id TEXT PRIMARY KEY, period TEXT, provider TEXT, rupiah INTEGER)',
  )
  if (!Number.isSafeInteger(limit) || limit < 0 || limit > 80000)
    throw Error('Batas API harus bilangan bulat dari 0 sampai 80000.')
  const configured = (p) =>
    typeof keys[p] === 'string' && Boolean(keys[p].trim())
  const spent = (period) =>
    db
      .prepare(
        'SELECT COALESCE(SUM(rupiah),0) AS total FROM costs WHERE period=?',
      )
      .get(period).total
  function state() {
    const period = monthOf(now())
    const used = spent(period)
    return {
      push: identity.state(),
      tasks: all(),
      model,
      online,
      budget: { used, period, limit },
      routes: {
        local: { name: model, ready: online },
        gemini: { name: cloudModels.gemini.name, ready: configured('gemini') },
        openai: { name: cloudModels.openai.name, ready: configured('openai') },
      },
    }
  }
  function validate(provider, kind, consent, prompt) {
    if (provider === 'local') return
    if (
      typeof provider !== 'string' ||
      !Object.hasOwn(cloudModels, provider) ||
      kind === 'personal'
    )
      fail('Pilih model lokal untuk tugas pribadi atau periksa nama penyedia.')
    if (!configured(provider)) fail('Kunci API belum dipasang di server.')
    if (consent !== provider)
      fail('Konfirmasi penyedia sebelum mengirim teks ke cloud.', 403)
    if (holdFor({ provider, kind, prompt }) + spent(monthOf(now())) > limit)
      fail('Sisa anggaran tidak cukup. Pilih model lokal.')
  }
  function reserve(task) {
    const id = randomUUID(),
      period = monthOf(now()),
      amount = holdFor(task)
    const r = db
      .prepare(
        'INSERT INTO costs SELECT ?,?,?,? WHERE (SELECT COALESCE(SUM(rupiah),0) FROM costs WHERE period=?) + ? <= ?',
      )
      .run(id, period, task.provider, amount, period, amount, limit)
    if (!r.changes)
      throw new PublicError(
        'Sisa anggaran tidak cukup. Pilih model lokal atau coba bulan depan.',
      )
    return id
  }
  const all = () =>
    db.prepare('SELECT * FROM tasks ORDER BY created DESC, rowid DESC').all()
  let online = false,
    busy = false,
    checking = false
  async function check() {
    if (checking) return
    checking = true
    try {
      online = (await available()).includes(model)
    } catch {
      online = false
    } finally {
      checking = false
    }
  }
  async function tick() {
    if (busy) return
    const task = db
      .prepare(
        "SELECT * FROM tasks WHERE status='queued' AND runAt<=? AND (provider!='local' OR ?=1) ORDER BY priority DESC,runAt,rowid LIMIT 1",
      )
      .get(now(), online ? 1 : 0)
    if (!task) return
    if (
      !db
        .prepare(
          "UPDATE tasks SET status='running' WHERE id=? AND status='queued'",
        )
        .run(task.id).changes
    )
      return
    busy = true
    const local = task.provider === 'local'
    try {
      let answer
      if (local) answer = await ask(task, model)
      else {
        if (
          task.kind === 'personal' ||
          !Object.hasOwn(cloudModels, task.provider) ||
          !configured(task.provider)
        )
          throw new PublicError(
            'Penyedia tidak tersedia. Periksa kunci API atau gunakan model lokal.',
          )
        const reservation = reserve(task)
        const result = await cloudReply(
          task,
          keys[task.provider].trim(),
          transport,
        )
        db.prepare('UPDATE costs SET rupiah=? WHERE id=?').run(
          result.cost,
          reservation,
        )
        answer = result.answer
      }
      db.prepare("UPDATE tasks SET status='review',answer=? WHERE id=?").run(
        answer,
        task.id,
      )
      void identity.notify().catch(() => {})
    } catch (e) {
      const msg =
        e instanceof PublicError
          ? e.message
          : local
            ? 'Periksa Ollama dan memori laptop.'
            : 'Layanan cloud tidak merespons. Cek koneksi dan pemakaian penyedia sebelum mencoba ulang.'
      db.prepare("UPDATE tasks SET status='failed',error=? WHERE id=?").run(
        msg,
        task.id,
      )
      if (local) await check()
    } finally {
      busy = false
    }
  }
  function update({
    action,
    id,
    kind,
    prompt,
    priority = false,
    delay = 0,
    provider = 'local',
    consent,
  }) {
    if (action === 'add') {
      if (
        typeof kind !== 'string' ||
        !Object.hasOwn(roles, kind) ||
        typeof prompt !== 'string' ||
        !prompt.trim() ||
        prompt.length > 6000 ||
        ![0, 15, 60, 180, -1].includes(delay)
      )
        fail('Periksa isi tugas, kategori, dan jadwal.')
      if (db.prepare('SELECT count(*) AS n FROM tasks').get().n >= 250)
        fail('Hapus beberapa tugas lama. Batas penyimpanan 250 tugas.')
      if (delay === -1) provider = 'local'
      validate(provider, kind, consent, prompt.trim())
      const t = now()
      db.prepare(
        'INSERT INTO tasks(id,kind,prompt,priority,created,runAt,status,provider) VALUES(?,?,?,?,?,?,?,?)',
      ).run(
        randomUUID(),
        kind,
        prompt.trim(),
        priority === true ? 1 : 0,
        t,
        t + Math.max(0, delay) * 60000,
        delay === -1 ? 'note' : 'queued',
        provider,
      )
      return
    }
    if (typeof id !== 'string') fail('ID tidak valid')
    const task = db.prepare('SELECT * FROM tasks WHERE id=?').get(id)
    if (!task) fail('Tugas tidak ditemukan', 404)
    const transitions = {
      done: ['review', 'note'],
      retry: ['failed', 'note'],
      remove: ['done', 'failed', 'note', 'queued', 'review'],
      stop: ['queued'],
      reopen: ['done'],
    }
    if (
      !Object.hasOwn(transitions, action) ||
      !transitions[action].includes(task.status)
    )
      fail('Status sudah berubah. Periksa kembali tugas.', 409)
    if (action === 'remove') db.prepare('DELETE FROM tasks WHERE id=?').run(id)
    else if (action === 'retry') {
      validate(provider, task.kind, consent, task.prompt)
      db.prepare(
        "UPDATE tasks SET status='queued',error='',runAt=?, provider=? WHERE id=?",
      ).run(now(), provider, id)
    } else if (action === 'stop')
      db.prepare(
        "UPDATE tasks SET status='note',provider='local' WHERE id=?",
      ).run(id)
    else
      db.prepare('UPDATE tasks SET status=? WHERE id=?').run(
        action === 'done'
          ? 'done'
          : action === 'reopen' && task.answer
            ? 'review'
            : 'note',
        id,
      )
  }
  const root = fileURLToPath(new URL('./dist/', import.meta.url))
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    )
    const json = (code, data) => {
      res.writeHead(code, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(data))
    }
    try {
      if (req.url === '/auth-info' && req.method === 'GET')
        return json(200, identity.info)
      if (req.url === '/api') {
        if (
          req.headers.origin &&
          req.headers.origin !== 'http://' + req.headers.host &&
          req.headers.origin !== 'https://' + req.headers.host
        )
          fail('Asal tidak diizinkan.', 403)
        if (!(await identity.accept(req.headers.authorization)))
          fail(
            firebase
              ? 'Sesi tidak valid atau akun bukan pemilik Nala.'
              : 'Kode akses tidak cocok. Lihat terminal server.',
            401,
          )
        if (req.method === 'POST') {
          let size = 0
          const chunks = []
          for await (const chunk of req) {
            size += chunk.length
            if (size > 40000) fail('Teks terlalu panjang.', 413)
            chunks.push(chunk)
          }
          let data
          try {
            data = JSON.parse(Buffer.concat(chunks))
          } catch {
            fail('Format salah.')
          }
          if (!data || typeof data !== 'object') fail('Data kosong.')
          if (
            typeof data.action === 'string' &&
            data.action.startsWith('push-')
          ) {
            if (!firebase) fail('Perlu login Firebase.', 403)
            await identity.change(data)
          } else update(data)
        } else if (req.method !== 'GET') fail('Metode salah', 405)
        return json(200, state())
      }
      const part = new URL(req.url, 'http://localhost').pathname
      const file = resolve(root, part === '/' ? 'index.html' : '.' + part)
      const mime = {
        '.html': 'text/html; charset=utf-8',
        '.css': 'text/css',
        '.js': 'application/javascript',
        '.ico': 'image/x-icon',
        '.png': 'image/png',
        '.ttf': 'font/ttf',
      }[extname(file)]
      if (!file.startsWith(root) || !mime || req.method !== 'GET')
        fail('Tidak ditemukan.', 404)
      const body = await readFile(file).catch(() =>
        fail('Jalankan npm run build untuk membuat dashboard.', 404),
      )
      res.writeHead(200, { 'Content-Type': mime })
      res.end(body)
    } catch (e) {
      json(e.status || 500, {
        error: e.status ? e.message : 'Server gagal memproses permintaan.',
      })
    }
  })
  return {
    server,
    token,
    check,
    tick,
    all,
    update,
    state,
    close() {
      server.close()
      db.close()
    },
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const folder = resolve(homedir(), '.nala-local')
  await mkdir(folder, { recursive: true, mode: 0o700 })
  const model = process.env.NALA_MODEL || 'qwen3:4b-instruct'
  const lan = process.argv.includes('--lan')
  const firebase = await configuredAuth(process.env, lan)
  let plus
  if (process.argv.includes('--plus')) {
    const { login } = await import('./Nala-Plus.mjs')
    plus = await login(folder)
    cloudModels.openai = { name: plus.name, input: 0, output: 0 }
  }
  const app = createAgent({
    transport: plus?.transport,
    firebase,
    path: resolve(folder, 'tasks.sqlite'),
    model,
    keys: {
      openai: plus ? 'chatgpt-plan' : process.env.OPENAI_API_KEY,
      gemini: process.env.GEMINI_API_KEY,
    },
    limit: Number(process.env.NALA_API_LIMIT_IDR ?? 80000),
  })

  app.server.listen(4321, lan ? '0.0.0.0' : '127.0.0.1', () => {
    if (firebase)
      console.log('Nala • Firebase aktif. Dashboard  http://127.0.0.1:4321/')
    else
      console.log(
        '\nNALA 3 AI    ' +
          model +
          '\nDashboard  http://127.0.0.1:4321/#' +
          app.token +
          '\nKode akses HP  ' +
          app.token,
      )
    if (lan) {
      console.log(
        'Mode LAN aktif melalui HTTP. Gunakan hanya untuk uji di Wi-Fi privat.',
      )
      for (const n of Object.values(networkInterfaces()).flat())
        if (n.family === 'IPv4' && !n.internal)
          console.log('Alamat HP  http://' + n.address + ':4321')
    }
    console.log('Tekan Ctrl+C untuk berhenti.\n')
    app.check()
    setInterval(app.check, 12000)
    setInterval(app.tick, 900)
  })
}
