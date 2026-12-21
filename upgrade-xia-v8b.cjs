
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const { execFileSync } =
  require('node:child_process')

const read = f =>
  fs.readFileSync(f,'utf8')
    .replace(/\r\n/g,'\n')

let server = read('server.mjs')
let app = read('App.js')

function patch(s,re,replace) {

  const matches = [...s.matchAll(
    new RegExp(
      re.source,
      re.flags.includes('g')
        ? re.flags
        : re.flags + 'g'
    )
  )]

  if (matches.length !== 1) {
    throw Error(
      'Versi berbeda, belum diubah: ' +
      re.source.slice(0,100)
    )
  }

  return s.replace(re,replace)
}

// Periksa versi sebelumnya

if (
  server.includes('./xia-orchestrator.mjs') ||
  app.includes('./XiaOrchestrator')
) {
  throw Error(
    'V8B sudah atau sebagian terpasang.'
  )
}

if (!server.includes('Retry503')) {
  throw Error('V8A belum terpasang.')
}

// Periksa file yang baru dibuat

execFileSync(
  process.execPath,
  ['--check','xia-orchestrator.mjs'],
  {stdio:'inherit'}
)

if (!read('XiaOrchestrator.js').includes(
  'export default function XiaOrchestrator'
)) {
  throw Error(
    'XiaOrchestrator.js belum lengkap.'
  )
}

// Import backend orchestrator

server =
  "import { createOrchestrator, plannerInstruction } from './xia-orchestrator.mjs'\n" +
  server

// Instruksi khusus Agent Planner

server = patch(
  server,
  /function instruction\(job\)\s*\{/,

  m => m + `
  const planSystem = plannerInstruction(job)
  if(planSystem) return planSystem`
)

// Inisialisasi orchestrator

server = patch(
  server,

  /\bfunction chats\(\)\s*\{/,

  m => `const orchestrator = createOrchestrator({
    db,
    now,
    fail,

    validateBatch(jobs){

      let estimated = 0

      for(const j of jobs){

        validate(
          j.provider,
          j.kind,
          j.provider,
          j.prompt
        )

        if(
          j.provider!=='local' &&
          !(planMode && j.provider==='openai')
        ){
          estimated += holdFor(j)
        }
      }

      if(
        estimated + spent(monthOf(now())) > limit
      ){
        fail(
          'Estimasi gabungan melebihi anggaran. Pilih Qwen3.'
        )
      }
    }
  })

  ` + m
)

// Sertakan rencana dalam state dashboard

server = patch(
  server,

  /\btasks:\s*all\(\),/,

  m => m + '\n      plans: orchestrator.list(),'
)

// Hubungkan endpoint orchestrator

server = patch(
  server,

  /\}\s*else\s+update\(data\)/,

  () => `} else if(
            typeof data.action==='string' &&
            data.action.startsWith('plan-')
          ){
            orchestrator.change(data)
          } else update(data)`
)

// Import halaman Agent

app =
  "import XiaOrchestrator from './XiaOrchestrator'\n" +
  app

// Tambahkan navigation page

app = patch(
  app,

  /\[\s*['"]Chat['"]\s*,\s*MessageCircle\s*\]\s*,/,

  m => m + "\n  ['Agent', ListOrdered],"
)

// Navigation desktop

app = patch(
  app,

  /\[5,\s*0,\s*1,\s*2,\s*3\]\.map\(nav\)/,

  () => '[6, 5, 0, 1, 2, 3].map(nav)'
)

// Navigation mobile

app = patch(
  app,

  /\[5,\s*0,\s*1,\s*2,\s*3,\s*4\]\.map\(nav\)/,

  () => '[6, 5, 0, 1, 2, 3, 4].map(nav)'
)

// Tampilkan halaman Agent

app = patch(
  app,

  /page\s*===\s*5\s*\?\s*<ChatPanel/,

  m => 'page === 6 ? <XiaOrchestrator data={data} request={request} busy={busy} error={error} /> : ' + m
)

// Buat backup

const backup = path.join(
  os.homedir(),
  '.nala-local',
  'v8b-upgrade-' + Date.now()
)

fs.mkdirSync(backup,{
  recursive:true
})

const files = {
  'server.mjs': server,
  'App.js': app
}

for(const f of Object.keys(files)) {

  fs.copyFileSync(
    f,
    path.join(backup,f)
  )
}

// Validasi sintaks backend

const tmp = path.join(
  backup,
  'check.mjs'
)

fs.writeFileSync(tmp,server)

execFileSync(
  process.execPath,
  ['--check',tmp],
  {stdio:'inherit'}
)

// Terapkan upgrade

try {

  for(const [f,s] of Object.entries(files)) {
    fs.writeFileSync(f,s)
  }

} catch(e) {

  for(const f of Object.keys(files)) {

    fs.copyFileSync(
      path.join(backup,f),
      f
    )
  }

  throw e
}

console.log('================================')
console.log('XIA AI V8B berhasil terpasang')
console.log('Agent Orchestrator aktif')
console.log('Backup:',backup)
console.log('================================')
