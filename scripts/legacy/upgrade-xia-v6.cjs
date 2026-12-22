const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const { execFileSync } =
  require('node:child_process')

const { parse } = require('@babel/parser')

const load = f =>
  fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')

function patch(s, a, b) {
  if (s.split(a).length !== 2) {
    throw Error(
      'Versi berbeda, belum diubah: ' +
      a.slice(0, 100)
    )
  }

  return s.replace(a, () => b)
}

let server = load('server.mjs')
let chat = load('XiaChat.js')

if (server.includes("from './xia-terminal.mjs'")) {
  throw Error('V6 sudah terpasang.')
}

execFileSync(
  process.execPath,
  ['--check', 'xia-terminal.mjs'],
  { stdio: 'inherit' }
)

// ====================================
// IMPORT TERMINAL
// ====================================

server = patch(
  server,
  "import { createWriter, parseWriteCall } from './xia-write.mjs'",
  "import { createWriter, parseWriteCall } from './xia-write.mjs'\nimport { withTerminal, parseCheckCall } from './xia-terminal.mjs'"
)

// ====================================
// INTEGRASI PROJECT TOOLS
// ====================================

server = patch(
  server,
  '  const project = createProjectTools(projectRoot)',
  '  const project = withTerminal(createProjectTools(projectRoot),writeRoot)'
)

server = patch(
  server,
  'p.writeAllowed===true?parseWriteCall(row.answer):null',
  'p.writeAllowed===true?(parseWriteCall(row.answer)||parseCheckCall(row.answer)):null'
)

// ====================================
// INSTRUKSI AI
// ====================================

server = patch(
  server,
  'Jika writeAllowed false, jangan usulkan perubahan.',
  'Jika writeAllowed true, kamu juga dapat mengusulkan {"tool":"check_js","path":"hello.js","mode":"commonjs"} untuk memeriksa sintaks file dalam sandbox. Gunakan mode module bila file memakai import/export. Pemeriksaan sintaks tidak menjalankan kode. Jika writeAllowed false, jangan usulkan perubahan atau cek terminal.'
)

// ====================================
// VALIDASI TERMINAL
// ====================================

server = patch(
  server,
  '            const call=parseToolCall(last.answer)',
  `            const call=parseToolCall(last.answer)||(
              writer.enabled&&last.provider==='local'&&
              JSON.parse(last.prompt).writeAllowed===true
                ?parseCheckCall(last.answer):null
            )`
)

// ====================================
// UPDATE DASHBOARD
// ====================================

chat = patch(
  chat,
  "?'Tinjau perubahan':'Setujui baca lokal'",
  "?'Tinjau perubahan':t.toolCall.tool==='check_js'?'Jalankan cek sintaks':'Setujui baca lokal'"
)

chat = patch(
  chat,
  'Rencana alat (belum dijalankan)',
  'Rencana alat'
)

chat = patch(
  chat,
  'Tulis lokal: xia-write-sandbox (Qwen3 saja)',
  'Tulis dan cek sintaks: xia-write-sandbox (Qwen3 saja)'
)

// ====================================
// VALIDASI JSX
// ====================================

parse(chat, {
  sourceType: 'module',
  plugins: ['jsx']
})

// ====================================
// BACKUP FILE
// ====================================

const backup = path.join(
  os.homedir(),
  '.nala-local',
  'v6-upgrade-' + Date.now()
)

fs.mkdirSync(backup, { recursive: true })

const files = {
  'server.mjs': server,
  'XiaChat.js': chat
}

for (const f of Object.keys(files)) {
  fs.copyFileSync(
    f,
    path.join(backup, f)
  )
}

// ====================================
// VALIDASI SERVER
// ====================================

const tmp = path.join(backup, 'check.mjs')

fs.writeFileSync(tmp, server)

execFileSync(
  process.execPath,
  ['--check', tmp],
  { stdio: 'inherit' }
)

// ====================================
// REPLACE FILE
// ====================================

try {
  for (const [f, s] of Object.entries(files)) {
    fs.writeFileSync(f, s)
  }
} catch (e) {

  for (const f of Object.keys(files)) {
    fs.copyFileSync(
      path.join(backup, f),
      f
    )
  }

  throw e
}

console.log('V6 terpasang. Backup:', backup)