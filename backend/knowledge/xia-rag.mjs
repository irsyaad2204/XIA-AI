import { DatabaseSync } from 'node:sqlite'
import { readFile, stat, mkdir } from 'node:fs/promises'
import { basename, dirname, extname, resolve, join, sep } from 'node:path'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createHash, randomUUID } from 'node:crypto'

export const MODEL = 'embeddinggemma:300m'
const MAX_TEXT = 160000

const problem = message =>
  Object.assign(new Error(message), { status: 400 })

async function localEmbed(input) {
  try {
    const tags = await fetch('http://127.0.0.1:11434/api/tags', {
      redirect: 'error',
      signal: AbortSignal.timeout(5000)
    })

    const list = (await tags.json()).models || []

    if (!tags.ok || !list.some(
      m => m.name === MODEL && !m.remote_host && !m.remote_model
    )) {
      throw Error()
    }

    const res = await fetch('http://127.0.0.1:11434/api/embed', {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: MODEL,
        input,
        truncate: false,
        keep_alive: '1m'
      }),
      signal: AbortSignal.timeout(110000)
    })

    if (!res.ok) throw Error()

    return (await res.json()).embeddings

  } catch {
    throw problem('Embedding lokal gagal. Pastikan Ollama aktif dan model EmbeddingGemma tersedia.')
  }
}

function unit(v) {
  if (!Array.isArray(v) || !v.length ||
      v.length > 4096 || !v.every(Number.isFinite)) {
    throw problem('Vektor embedding tidak valid.')
  }

  const norm = Math.hypot(...v)

  if (!(norm > 0) || !Number.isFinite(norm)) {
    throw problem('Vektor kosong.')
  }

  return v.map(x => x / norm)
}

export function chunkPages(pages) {
  let length = 0
  const result = []

  for (const page of pages) {
    const text = page.text
      .replace(/\r\n/g, '\n')
      .replace(/\0/g, '')
      .trim()

    length += text.length

    if (length > MAX_TEXT) {
      throw problem('Teks terlalu panjang.')
    }

    const chars = Array.from(text)

    for (let i = 0; i < chars.length; i += 600) {
      const piece = chars.slice(i, i + 720).join('').trim()

      if (piece) {
        result.push({
          page: page.page || null,
          text: piece
        })
      }

      if (i + 720 >= chars.length) break
    }
  }

  if (!result.length) {
    throw problem('Dokumen tidak memiliki teks. PDF hasil scan membutuhkan OCR.')
  }

  return result
}

export function createKnowledge(db, { embed = localEmbed } = {}) {
  db.exec(`
    PRAGMA busy_timeout=5000;

    CREATE TABLE IF NOT EXISTS xia_docs(
      id TEXT PRIMARY KEY,
      name TEXT,
      sha TEXT UNIQUE,
      model TEXT,
      created INTEGER
    );

    CREATE TABLE IF NOT EXISTS xia_chunks(
      id TEXT PRIMARY KEY,
      docId TEXT,
      part INTEGER,
      page INTEGER,
      text TEXT,
      vector TEXT
    );

    CREATE INDEX IF NOT EXISTS xia_chunks_doc
    ON xia_chunks(docId);
  `)

  const list = () => db.prepare(
    "SELECT d.id,d.name,d.created,COUNT(c.id) AS chunks FROM xia_docs d JOIN xia_chunks c ON c.docId=d.id WHERE d.model=? GROUP BY d.id ORDER BY d.created DESC"
  ).all(MODEL)

  async function add(name, pages) {
    name = basename(name).slice(0, 180)

    const chunks = chunkPages(pages)

    const sha = createHash('sha256')
      .update(JSON.stringify(pages))
      .digest('hex')

    const existing = db.prepare(
      'SELECT id FROM xia_docs WHERE sha=?'
    ).get(sha)

    if (existing) {
      return {
        id: existing.id,
        duplicate: true
      }
    }

    function checkCapacity() {
      if (
        db.prepare('SELECT count(*) AS n FROM xia_docs').get().n >= 40 ||
        db.prepare('SELECT count(*) AS n FROM xia_chunks').get().n + chunks.length > 2000
      ) {
        throw problem('Batas knowledge base tercapai.')
      }
    }

    checkCapacity()

    const vectors = []

    for (let i = 0; i < chunks.length; i += 8) {
      const batch = chunks.slice(i, i + 8)

      const result = await embed(
        batch.map(c => name + '\n' + c.text)
      )

      if (!Array.isArray(result) || result.length !== batch.length) {
        throw problem('Jumlah embedding tidak cocok.')
      }

      vectors.push(...result.map(unit))
    }

    if (vectors.some(v => v.length !== vectors[0].length)) {
      throw problem('Dimensi embedding tidak cocok.')
    }

    const id = randomUUID()

    db.exec('BEGIN IMMEDIATE')

    try {
      checkCapacity()

      const same = db.prepare(
        'SELECT id FROM xia_docs WHERE sha=?'
      ).get(sha)

      if (same) {
        db.exec('ROLLBACK')
        return { id: same.id, duplicate: true }
      }

      db.prepare('INSERT INTO xia_docs VALUES(?,?,?,?,?)')
        .run(id, name, sha, MODEL, Date.now())

      const insert = db.prepare(
        'INSERT INTO xia_chunks VALUES(?,?,?,?,?,?)'
      )

      chunks.forEach((c, i) => insert.run(
        randomUUID(),
        id,
        i + 1,
        c.page,
        c.text,
        JSON.stringify(vectors[i])
      ))

      db.exec('COMMIT')

      return {
        id,
        chunks: chunks.length
      }

    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }

  async function search(query) {
    if (typeof query !== 'string' ||
        !query.trim() ||
        Buffer.byteLength(query) > 4000) {
      throw problem('Pertanyaan pencarian tidak valid.')
    }

    if (!list().length) {
      throw problem('Belum ada dokumen.')
    }

    const result = await embed([query.trim()])
    const q = unit(result?.[0])

    const rows = db.prepare(
      "SELECT c.id,d.name,c.part,c.page,c.text,c.vector FROM xia_chunks c JOIN xia_docs d ON d.id=c.docId WHERE d.model=?"
    ).all(MODEL)

    const scores = rows.map(({ vector, ...row }) => {
      const v = JSON.parse(vector)

      if (v.length !== q.length) {
        return { ...row, score: -Infinity }
      }

      return {
        ...row,
        score: v.reduce((n, x, i) => n + x * q[i], 0)
      }

    }).filter(r => Number.isFinite(r.score))
      .sort((a, b) => b.score - a.score)

    if (!scores.length) {
      throw problem('Dimensi index berbeda. Impor ulang dokumen.')
    }

    const selected = []
    let bytes = 0

    for (const row of scores) {
      const n = Buffer.byteLength(
        JSON.stringify({ ...row, ref: 'R1' })
      )

      if (bytes + n > 2700) continue

      selected.push({
        ...row,
        score: Math.round(row.score * 1000) / 1000
      })

      bytes += n

      if (selected.length === 3) break
    }

    return selected
  }

  function resolveSources(ids) {
    if (ids === undefined) return []

    if (
      !Array.isArray(ids) ||
      ids.length > 3 ||
      new Set(ids).size !== ids.length ||
      ids.some(id => typeof id !== 'string')
    ) {
      throw problem('Referensi tidak valid.')
    }

    const find = db.prepare(
      "SELECT d.name,c.part,c.page,c.text FROM xia_chunks c JOIN xia_docs d ON d.id=c.docId WHERE c.id=? AND d.model=?"
    )

    const refs = ids.map((id, i) => {
      const row = find.get(id, MODEL)

      if (!row) {
        throw problem('Sumber sudah dihapus.')
      }

      return {
        ref: 'R' + (i + 1),
        ...row
      }
    })

    if (Buffer.byteLength(JSON.stringify(refs)) > 3000) {
      throw problem('Kutipan terlalu panjang.')
    }

    return refs
  }

  function remove(id) {
    if (
      typeof id !== 'string' ||
      !db.prepare('SELECT id FROM xia_docs WHERE id=?').get(id)
    ) {
      throw problem('Dokumen tidak ditemukan.')
    }

    db.exec('BEGIN IMMEDIATE')

    try {
      db.prepare('DELETE FROM xia_chunks WHERE docId=?').run(id)
      db.prepare('DELETE FROM xia_docs WHERE id=?').run(id)

      db.exec('COMMIT')

    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }

  return {
    list,
    add,
    search,
    resolveSources,
    remove
  }
}

export async function readDocument(file) {
  const info = await stat(file)

  if (!info.isFile() || info.size > 10 * 1024 * 1024) {
    throw problem('Pilih file maksimal 10 MB.')
  }

  const bytes = await readFile(file)
  const ext = extname(file).toLowerCase()

  if (ext === '.pdf') {
    const { getDocument } = await import(
      'pdfjs-dist/legacy/build/pdf.mjs'
    )

    const root = dirname(
      createRequire(import.meta.url)
        .resolve('pdfjs-dist/package.json')
    )

    const task = getDocument({
      data: new Uint8Array(bytes),
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: false,
      stopAtErrors: true,
      standardFontDataUrl: join(root, 'standard_fonts') + sep,
      cMapUrl: join(root, 'cmaps') + sep,
      cMapPacked: true
    })

    try {
      const pdf = await task.promise

      if (pdf.numPages > 80) {
        throw problem('PDF maksimal 80 halaman.')
      }

      const pages = []

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i)

        const text = (await page.getTextContent()).items
          .map(x => typeof x.str === 'string'
            ? x.str + (x.hasEOL ? '\n' : ' ')
            : '')
          .join('')

        pages.push({
          page: i,
          text
        })

        page.cleanup()
      }

      return pages

    } finally {
      await task.destroy()
    }
  }

  if (ext === '.docx') {
    const { default: JSZip } = await import('jszip')
    const { DOMParser } = await import('@xmldom/xmldom')

    const zip = await JSZip.loadAsync(bytes)
    const entry = zip.file('word/document.xml')

    if (!entry || entry._data?.uncompressedSize > 5000000) {
      throw problem('DOCX tidak valid atau terlalu besar.')
    }

    const xml = await entry.async('string')

    if (xml.length > 5000000 || /<!DOCTYPE|<!ENTITY/i.test(xml)) {
      throw problem('XML dokumen tidak didukung.')
    }

    const doc = new DOMParser().parseFromString(
      xml,
      'application/xml'
    )

    const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

    const text = Array.from(
      doc.getElementsByTagNameNS(ns, 'p')
    ).map(p =>
      Array.from(p.getElementsByTagNameNS(ns, 't'))
        .map(t => t.textContent)
        .join('')
    ).join('\n')

    return [{ page: null, text }]
  }

  if (
    ![
      '.txt', '.md', '.csv', '.json', '.js', '.jsx',
      '.ts', '.tsx', '.py', '.html', '.css', '.sql',
      '.java', '.kt', '.dart', '.php', '.yaml',
      '.yml', '.xml', '.log'
    ].includes(ext) ||
    /(?:^|[._-])(secret|credentials|password|admin|env)(?:[._-]|$)/i.test(basename(file))
  ) {
    throw problem('Tipe file tidak didukung. Jangan impor file kredensial.')
  }

  const text = new TextDecoder(
    'utf-8',
    { fatal: true }
  ).decode(bytes)

  if (text.includes('\0')) {
    throw problem('File bukan teks.')
  }

  return [{ page: null, text }]
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  let db

  try {
    const folder = join(homedir(), '.nala-local')

    await mkdir(folder, { recursive: true })

    db = new DatabaseSync(
      join(folder, 'tasks.sqlite')
    )

    const kb = createKnowledge(db)
    const [action, file] = process.argv.slice(2)

    if (action === 'list') {
      console.table(kb.list())

    } else if (action === 'import' && file) {
      const out = await kb.add(
        basename(file),
        await readDocument(file)
      )

      console.log(
        out.duplicate
          ? 'Dokumen sudah diindeks.'
          : 'Berhasil mengindeks ' + out.chunks + ' potongan teks.'
      )

    } else {
      throw problem(
        'Gunakan: npm run knowledge -- import "lokasi-file" atau npm run knowledge -- list'
      )
    }

  } catch (e) {
    console.error(
      e.status
        ? e.message
        : 'Impor gagal. Periksa file dan akses SQLite.'
    )

    process.exitCode = 1

  } finally {
    db?.close()
  }
}