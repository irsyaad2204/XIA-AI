
import { randomUUID, createHash } from 'node:crypto'

const prefix = 'xia-plan:'

export function plannerInstruction(job) {
  if (!job.chatId?.startsWith(prefix)) return null

  return 'Kamu perencana XIA AI lokal. Pecah permintaan pengguna menjadi 1 sampai 4 tugas independen yang bisa dikerjakan paralel. Jika pekerjaan saling bergantung, gabungkan menjadi satu subtugas. Keluarkan hanya JSON {"steps":[{"kind":"code","prompt":"instruksi lengkap dan mandiri, termasuk konteks yang diperlukan"}]}. Pilih kind dari code, study, personal sesuai kebutuhan. Jangan usulkan pengiriman pesan, modifikasi file, eksekusi program, atau akses akun. Hanya tugas berupa draf teks. Jangan mengarang data, sumber, atau hasil. Jangan gunakan markdown.'
}

function parse(answer) {
  try {
    const clean = answer
      .trim()
      .replace(/^\x60\x60\x60(?:json)?\s*/i, '')
      .replace(/\s*\x60\x60\x60$/, '')

    const steps = JSON.parse(clean).steps

    if (
      !Array.isArray(steps) ||
      steps.length < 1 ||
      steps.length > 4
    ) return null

    if (steps.some(s =>
      !s ||
      !['code','study','personal'].includes(s.kind) ||
      typeof s.prompt !== 'string' ||
      !s.prompt.trim() ||
      s.prompt.length > 1800
    )) return null

    return steps.map(s => ({
      kind: s.kind,
      prompt: s.prompt.trim()
    }))

  } catch {
    return null
  }
}

const version = steps =>
  createHash('sha256')
    .update(JSON.stringify(steps))
    .digest('hex')

export function createOrchestrator({
  db,
  now,
  validateBatch,
  fail
}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS xia_plans(
      id TEXT PRIMARY KEY,
      goal TEXT NOT NULL,
      planner TEXT NOT NULL,
      created INTEGER NOT NULL,
      children TEXT
    )
  `)

  const task = id =>
    db.prepare(
      'SELECT * FROM tasks WHERE id=?'
    ).get(id)

  const get = id =>
    db.prepare(
      'SELECT * FROM xia_plans WHERE id=?'
    ).get(id)

  const insert = db.prepare(
    'INSERT INTO tasks(id,kind,prompt,priority,created,runAt,status,provider,chatId) VALUES(?,?,?,?,?,?,?,?,?)'
  )

  function tx(fn) {
    db.exec('BEGIN')

    try {
      const result = fn()
      db.exec('COMMIT')
      return result

    } catch(e) {
      db.exec('ROLLBACK')
      throw e
    }
  }

  function list() {
    return db.prepare(
      'SELECT * FROM xia_plans ORDER BY created DESC,rowid DESC'
    ).all().map(p => {

      const t = task(p.planner)

      const steps = t?.status === 'review'
        ? parse(t.answer)
        : null

      const children = p.children
        ? JSON.parse(p.children).map(id => {

          const x = task(id)

          return x ? {
            id,
            kind: x.kind,
            prompt: x.prompt,
            provider: x.provider,
            status: x.status,
            answer: x.answer,
            error: x.error
          } : {
            id,
            status: 'removed'
          }
        }) : null

      return {
        id: p.id,
        goal: p.goal,
        steps,
        children,
        version: steps ? version(steps) : null,

        status: children
          ? 'submitted'
          : t?.status === 'review'
            ? (steps ? 'ready' : 'invalid')
            : (t?.status || 'failed'),

        error: t?.error || ''
      }
    })
  }

  function change(data) {

    // Membuat rencana baru dengan Qwen3

    if (data.action === 'plan-new') {

      if (
        typeof data.prompt !== 'string' ||
        !data.prompt.trim() ||
        data.prompt.length > 2400
      ) fail('Isi instruksi maksimal 2400 karakter.')

      if (
        db.prepare(
          'SELECT COUNT(*) AS n FROM xia_plans'
        ).get().n >= 12
      ) fail('Hapus rencana lama. Maksimal 12 rencana.')

      const id = randomUUID()
      const planner = randomUUID()
      const t = now()

      return tx(() => {

        db.prepare(
          'INSERT INTO xia_plans VALUES(?,?,?,?,NULL)'
        ).run(
          id,
          data.prompt.trim(),
          planner,
          t
        )

        insert.run(
          planner,
          'study',
          data.prompt.trim(),
          0,
          t,
          t,
          'queued',
          'local',
          prefix + id
        )
      })
    }

    if (typeof data.id !== 'string')
      fail('ID rencana tidak valid.')

    const p = get(data.id)

    if (!p)
      fail('Rencana tidak ditemukan.',404)

    const t = task(p.planner)

    // Hapus rencana tanpa menghapus hasil subtugas

    if (data.action === 'plan-delete') {

      if (t?.status === 'running')
        fail('Tunggu perencanaan selesai.',409)

      return tx(() => {

        db.prepare(
          'DELETE FROM tasks WHERE id=?'
        ).run(p.planner)

        db.prepare(
          'DELETE FROM xia_plans WHERE id=?'
        ).run(p.id)
      })
    }

    // Ulangi perencanaan apabila gagal

    if (data.action === 'plan-retry') {

      if (
        p.children ||
        !t ||
        !(
          t.status === 'failed' ||
          (t.status === 'review' && !parse(t.answer))
        )
      ) fail('Rencana tidak dapat diulang.',409)

      db.prepare(
        "UPDATE tasks SET status='queued',runAt=?,error='',answer='' WHERE id=?"
      ).run(now(),p.planner)

      return
    }

    // Delegasikan subtugas setelah persetujuan

    if (data.action !== 'plan-submit')
      fail('Aksi rencana tidak valid.')

    if (p.children || t?.status !== 'review')
      fail('Rencana belum siap atau sudah dikirim.',409)

    const steps = parse(t.answer)

    if (
      !steps ||
      data.version !== version(steps) ||
      data.approved !== true ||
      !Array.isArray(data.providers) ||
      data.providers.length !== steps.length
    ) fail('Tinjau rencana dan setujui semua tujuan model.',403)

    const jobs = steps.map((s,i) => {

      const provider = data.providers[i]

      if (
        !['local','openai','gemini','claude'].includes(provider) ||
        (s.kind === 'personal' && provider !== 'local')
      ) fail('Model tidak valid atau tugas pribadi bukan lokal.')

      return {
        ...s,
        provider
      }
    })

    // Validasi akses model dan anggaran

    validateBatch(jobs)

    if (
      db.prepare(
        'SELECT COUNT(*) AS n FROM tasks WHERE chatId IS NULL'
      ).get().n + jobs.length > 250
    ) fail('Kapasitas antrean tidak mencukupi.')

    // Masukkan seluruh subtugas secara atomik

    return tx(() => {

      const ids = []
      const time = now()

      for (const j of jobs) {

        const id = randomUUID()

        insert.run(
          id,
          j.kind,
          j.prompt,
          0,
          time,
          time,
          'queued',
          j.provider,
          null
        )

        ids.push(id)
      }

      db.prepare(
        'UPDATE xia_plans SET children=? WHERE id=?'
      ).run(JSON.stringify(ids),p.id)
    })
  }

  return {
    list,
    change
  }
}
