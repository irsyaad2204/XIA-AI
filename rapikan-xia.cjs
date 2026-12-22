const fs = require('node:fs')
const p = require('node:path')
const os = require('node:os')

const { execFileSync } =
  require('node:child_process')

const exists = f => fs.existsSync(f)

const read = f =>
  fs.readFileSync(f, 'utf8')

// Daftar struktur folder baru

const moves = {
  'App.js':
    'src/App.js',

  'Art.js':
    'src/components/Art.js',

  'NalaV2.js':
    'src/components/NalaV2.js',

  'XiaChat.js':
    'src/screens/XiaChat.js',

  'XiaApps.js':
    'src/screens/XiaApps.js',

  'XiaOrchestrator.js':
    'src/screens/XiaOrchestrator.js',

  'account.js':
    'src/services/account.js',

  'push.js':
    'src/services/push.js',

  'push.android.js':
    'src/services/push.android.js',

  'server.mjs':
    'backend/server.mjs',

  'Nala-Plus.mjs':
    'backend/ai/Nala-Plus.mjs',

  'firebase-server.mjs':
    'backend/auth/firebase-server.mjs',

  'xia-orchestrator.mjs':
    'backend/agents/xia-orchestrator.mjs',

  'xia-rag.mjs':
    'backend/knowledge/xia-rag.mjs',

  'xia-apps.mjs':
    'backend/tools/xia-apps.mjs',

  'xia-tools.mjs':
    'backend/tools/xia-tools.mjs',

  'xia-write.mjs':
    'backend/tools/xia-write.mjs',

  'xia-terminal.mjs':
    'backend/tools/xia-terminal.mjs'
}

// Validasi struktur awal

if (
  exists('backend/server.mjs') ||
  exists('src/App.js')
) {
  throw Error(
    'Struktur baru sudah ada. Jangan jalankan ulang.'
  )
}

for (const f of [
  ...Object.keys(moves),
  'index.js',
  'package.json'
]) {
  if (
    !exists(f) ||
    !fs.lstatSync(f).isFile()
  ) {
    throw Error(
      'File wajib tidak ditemukan: ' + f
    )
  }
}

// File opsional

for (const [f, dest] of Object.entries({
  'FIREBASE.md': 'docs/FIREBASE.md',
  'smoke.mjs': 'scripts/smoke.mjs'
})) {
  if (exists(f))
    moves[f] = dest
}

// Arsipkan script upgrade lama

for (const ent of fs.readdirSync('.', {
  withFileTypes: true
})) {
  if (!ent.isFile()) continue

  if (
    /^(?:upgrade-(?:xia|nala)[\w.-]*|redesign-xia-agent|replace-xia-port|preview-ui)\.(?:cjs|mjs)$/i
      .test(ent.name)
  ) {
    moves[ent.name] =
      'scripts/legacy/' + ent.name
  }
}

// Fungsi path relatif

function rel(from, to) {
  let s = p.posix.relative(
    p.posix.dirname(from),
    to
  )

  return s.startsWith('.')
    ? s
    : './' + s
}

// Memperbarui import

function imports(text, from, to) {
  return text.replace(
    /((?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s*))(['"])(\.{1,2}\/[^'"]+)\2/g,

    (full, prefix, q, spec) => {
      const old = p.posix.normalize(
        p.posix.join(
          p.posix.dirname(from),
          spec
        )
      )

      const exact =
        Object.hasOwn(moves, old)

      const implicit =
        !p.posix.extname(old) &&
        Object.hasOwn(
          moves,
          old + '.js'
        )

      const target = exact
        ? moves[old]
        : implicit
          ? moves[old + '.js'].slice(0, -3)
          : null

      if (target) {
        return prefix +
          q +
          rel(to, target) +
          q
      }

      if (old.startsWith('assets/')) {
        return prefix +
          q +
          rel(to, old) +
          q
      }

      if (
        old === 'server.mjs' &&
        to.startsWith('scripts/')
      ) {
        return prefix +
          q +
          rel(to, 'server.mjs') +
          q
      }

      return full
    }
  )
}

const output = new Map()

const original = new Set(
  Object.keys(moves)
)

// Siapkan seluruh perubahan sebelum menulis

for (const [from, to] of Object.entries(moves)) {
  if (exists(to)) {
    throw Error(
      'Tujuan sudah ada: ' + to
    )
  }

  if (to.startsWith('scripts/legacy/'))
    continue

  let text = imports(
    read(from),
    from,
    to
  )

  // Memindahkan implementasi server
  // tanpa mengubah perintah menjalankan server

  if (from === 'server.mjs') {
    const guard =
      /if\s*\(\s*process\.argv\[1\]\s*&&\s*resolve\(process\.argv\[1\]\)\s*===\s*fileURLToPath\(import\.meta\.url\)\s*\)\s*\{/

    if (
      !guard.test(text) ||
      !text.includes(
        "new URL('./dist/', import.meta.url)"
      )
    ) {
      throw Error(
        'Entry point server berbeda. Tidak ada file diubah.'
      )
    }

    text = text
      .replace(
        guard,
        'export async function main() {'
      )
      .replace(
        "new URL('./dist/', import.meta.url)",
        "new URL('../dist/', import.meta.url)"
      )
  }

  // Perbarui petunjuk CLI knowledge base

  if (
    from === 'XiaChat.js' ||
    from === 'xia-rag.mjs'
  ) {
    text = text.replaceAll(
      'node xia-rag.mjs',
      'npm run knowledge --'
    )
  }

  output.set(to, text)
}

// Perbarui index.js dan dokumentasi

for (const f of [
  'index.js',
  'README.md'
]) {
  if (!exists(f)) continue

  original.add(f)

  let text = imports(
    read(f),
    f,
    f
  )

  if (f === 'README.md') {
    text = text
      .replaceAll(
        '(FIREBASE.md)',
        '(docs/FIREBASE.md)'
      )
      .replaceAll(
        'App.js memuat',
        'src/App.js memuat'
      )
      .replaceAll(
        'Art.js berisi',
        'src/components/Art.js berisi'
      )
      .replaceAll(
        'node xia-rag.mjs',
        'npm run knowledge --'
      )
  }

  output.set(f, text)
}

// Perbarui import pada unit test

if (exists('tests')) {
  for (const name of fs.readdirSync('tests')) {
    if (!name.endsWith('.mjs'))
      continue

    const f = 'tests/' + name

    const before = read(f)

    const after = imports(
      before,
      f,
      f
    )

    if (before !== after) {
      original.add(f)
      output.set(f, after)
    }
  }
}

// Perbarui npm scripts

const pkg = JSON.parse(
  read('package.json')
)

pkg.scripts = {
  ...pkg.scripts,

  knowledge:
    'node backend/knowledge/xia-rag.mjs'
}

if (moves['smoke.mjs']) {
  pkg.scripts.smoke =
    'node scripts/smoke.mjs'
}

original.add('package.json')

output.set(
  'package.json',
  JSON.stringify(pkg, null, 2) + '\n'
)

// Buat server launcher baru di root

output.set(
  'server.mjs',
  `import { main } from './backend/server.mjs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export * from './backend/server.mjs'

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main()
}
`
)

// Backup source lama

const backup = p.join(
  os.homedir(),
  '.nala-local',
  'refactor-' + Date.now()
)

fs.mkdirSync(backup, {
  recursive: true
})

for (const f of original) {
  const dest = p.join(backup, f)

  fs.mkdirSync(
    p.dirname(dest),
    { recursive: true }
  )

  fs.copyFileSync(f, dest)
}

// Simpan struktur baru

const created = []

try {
  for (const [to, text] of output) {
    fs.mkdirSync(
      p.dirname(to),
      { recursive: true }
    )

    if (!exists(to))
      created.push(to)

    fs.writeFileSync(
      to,
      text,
      'utf8'
    )
  }

  // Pindahkan script upgrade lama

  for (const [from, to] of Object.entries(moves)) {
    if (!to.startsWith('scripts/legacy/'))
      continue

    fs.mkdirSync(
      p.dirname(to),
      { recursive: true }
    )

    fs.copyFileSync(
      from,
      to,
      fs.constants.COPYFILE_EXCL
    )

    created.push(to)
  }

  // Validasi seluruh file backend

  for (const f of [
    'server.mjs',
    ...Object.values(moves).filter(
      f =>
        f.startsWith('backend/') &&
        f.endsWith('.mjs')
    )
  ]) {
    execFileSync(
      process.execPath,
      ['--check', f],
      { stdio: 'inherit' }
    )
  }

  // Hapus lokasi file source lama
  // hanya setelah validasi berhasil

  for (const from of Object.keys(moves)) {
    if (from !== 'server.mjs') {
      fs.unlinkSync(from)
    }
  }

} catch (error) {
  // Rollback jika migrasi gagal

  for (const f of created.reverse()) {
    fs.rmSync(f, {
      force: true
    })
  }

  for (const f of original) {
    fs.mkdirSync(
      p.dirname(f),
      { recursive: true }
    )

    fs.copyFileSync(
      p.join(backup, f),
      f
    )
  }

  throw error
}

// Arsipkan file backup server lama

for (const ent of fs.readdirSync('.', {
  withFileTypes: true
})) {
  if (
    !ent.isFile() ||
    !/^server\.mjs\.\d+.*$/i.test(ent.name)
  ) continue

  try {
    const dest = p.join(
      backup,
      'old-backups',
      ent.name
    )

    fs.mkdirSync(
      p.dirname(dest),
      { recursive: true }
    )

    fs.copyFileSync(
      ent.name,
      dest,
      fs.constants.COPYFILE_EXCL
    )

    fs.unlinkSync(ent.name)

  } catch {
    console.warn(
      'Backup lama tetap di root: ' +
      ent.name
    )
  }
}

console.log(
  'Struktur baru berhasil dibuat.'
)

console.log(
  'Backup source: ' + backup
)