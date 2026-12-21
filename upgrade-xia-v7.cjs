const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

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

if (server.includes('const activeProviders = new Set()')) {
  throw Error('V7 sudah terpasang.')
}

// ====================================
// KONFIGURASI WORKER
// ====================================

server = patch(
  server,
  "  writeRoot='',",
  "  writeRoot='',\n  workers=2,"
)

server = patch(
  server,
  "  const db = new DatabaseSync(path)",
  `  if(![1,2].includes(workers))
    throw Error('XIA_WORKERS hanya boleh 1 atau 2.')

  const activeProviders = new Set()

  const db = new DatabaseSync(path)`
)

// ====================================
// STATUS WORKER
// ====================================

server = patch(
  server,
  '      writer: writer.state(),',
  `      writer: writer.state(),

      workers: {
        limit: workers,
        active: activeProviders.size,
        providers: [...activeProviders]
      },`
)

// ====================================
// MULTITASKING SCHEDULER
// ====================================

server = patch(
  server,
  '  let online = false,\n    busy = false,\n    checking = false',
  '  let online = false,\n    checking = false'
)

server = patch(
  server,
  `    if (busy) return
    const task = db
      .prepare(
        "SELECT * FROM tasks WHERE status='queued' AND runAt<=? AND (provider!='local' OR ?=1) ORDER BY priority DESC,runAt,rowid LIMIT 1",
      )
      .get(now(), online ? 1 : 0)`,

  `    if(activeProviders.size>=workers) return

    const active=[...activeProviders]

    const excluded=active.length
      ? ' AND provider NOT IN ('+
        active.map(()=>'?').join(',')+')'
      : ''

    const task=db.prepare(
      "SELECT * FROM tasks WHERE status='queued' AND runAt<=? AND (provider!='local' OR ?=1)"+
      excluded+
      " ORDER BY priority DESC,runAt,rowid LIMIT 1"
    ).get(
      now(),
      online?1:0,
      ...active
    )`
)

// ====================================
// AKTIFKAN WORKER
// ====================================

server = patch(
  server,
  '    busy = true\n    const local =',
  '    activeProviders.add(task.provider)\n    const local ='
)

// ====================================
// LEPASKAN WORKER
// ====================================

server = patch(
  server,
  '      busy = false\n    }\n  }\n  function update',
  '      activeProviders.delete(task.provider)\n    }\n  }\n  function update'
)

// ====================================
// ENVIRONMENT
// ====================================

server = patch(
  server,
  "    writeRoot: lan ? '' : (process.env.XIA_WRITE_ROOT || ''),",
  "    writeRoot: lan ? '' : (process.env.XIA_WRITE_ROOT || ''),\n    workers: Number(process.env.XIA_WORKERS ?? 2),"
)

// ====================================
// INDIKATOR WORKER DI DASHBOARD
// ====================================

chat = patch(
  chat,
  "    <Text style={{fontWeight:'bold'}}>Riwayat chat ({chats.length}/12)</Text>",

  `    {data.workers&&
      <View style={{
        backgroundColor:'#f4f1eb',
        borderRadius:10,
        padding:10,
        gap:4
      }}>

        <Text style={{fontWeight:'bold'}}>
          Worker {data.workers.active}/{data.workers.limit}
        </Text>

        <Text style={{
          fontSize:12,
          color:'#726f69'
        }}>
          {data.workers.providers.length
            ? data.workers.providers
                .map(p=>models[p]||p)
                .join(' · ')
            : 'Tidak ada model yang sedang mengerjakan tugas'
          }
        </Text>

      </View>
    }

    <Text style={{fontWeight:'bold'}}>
      Riwayat chat ({chats.length}/12)
    </Text>`
)

// ====================================
// VALIDASI JSX
// ====================================

parse(chat, {
  sourceType: 'module',
  plugins: ['jsx']
})

// ====================================
// BACKUP FILE LAMA
// ====================================

const backup = path.join(
  os.homedir(),
  '.nala-local',
  'v7-upgrade-' + Date.now()
)

fs.mkdirSync(backup, {
  recursive: true
})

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

const tmp = path.join(
  backup,
  'check.mjs'
)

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

console.log('V7 terpasang. Backup:', backup)