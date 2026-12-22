const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const { execFileSync } =
  require('node:child_process')

const read = f =>
  fs.readFileSync(f, 'utf8')
    .replace(/\r\n/g, '\n')

function patch(text, anchor, value) {
  if (text.split(anchor).length !== 2) {
    throw Error(
      'Versi berbeda, file belum diubah: ' +
      anchor.slice(0, 120)
    )
  }

  return text.replace(
    anchor,
    () => value
  )
}

const files = [
  'server.mjs',
  'App.js'
]

let server = read(files[0])
let app = read(files[1])

if (
  server.includes("from './xia-apps.mjs'") ||
  app.includes("from './XiaApps'")
) {
  throw Error(
    'V9A sudah atau sebagian terpasang.'
  )
}

if (
  !read('xia-apps.mjs')
    .includes('export function createAppManager') ||
  !read('XiaApps.js')
    .includes('export default function XiaApps')
) {
  throw Error('Lengkapi kedua file baru dahulu.')
}

execFileSync(
  process.execPath,
  ['--check', 'xia-apps.mjs'],
  { stdio: 'inherit' }
)

// Import Application Manager

server =
  "import { createAppManager } from './xia-apps.mjs'\n" +
  server

server = patch(
  server,
  "  writeRoot='',",
  "  writeRoot='',\n  desktopApps=false,"
)

// Inisialisasi backend

server = patch(
  server,
  '  const db = new DatabaseSync(path)',
  '  const db = new DatabaseSync(path)\n' +
  '  const appManager = createAppManager({db, enabled:desktopApps, now})'
)

// Tambahkan state

server = patch(
  server,
  '      writer: writer.state(),',
  '      writer: writer.state(),\n' +
  '      apps: appManager.state(),'
)

// Endpoint aplikasi

server = patch(
  server,
  "          if(data.action==='tool-preview'){",
  `          if(data.action==='app-preview'||data.action==='app-open'){
            const local=[
              '127.0.0.1',
              '::1',
              '::ffff:127.0.0.1'
            ].includes(req.socket.remoteAddress)

            const hostOK=/^(127\\.0\\.0\\.1|localhost|\\[::1\\])(?::\\d{1,5})?$/i.test(req.headers.host||'')

            if(!desktopApps||!local||!hostOK)
              fail('Akses aplikasi hanya tersedia di laptop lokal.',403)

            if(data.action==='app-preview')
              return json(200,{
                ...state(),
                appPreview:appManager.preview(data.app)
              })

            await appManager.open(data)
            return json(200,state())
          }
          if(data.action==='tool-preview'){`
)

// Konfigurasi akses desktop

server = patch(
  server,
  "    writeRoot: lan ? '' : (process.env.XIA_WRITE_ROOT || ''),",
  "    writeRoot: lan ? '' : (process.env.XIA_WRITE_ROOT || ''),\n" +
  "    desktopApps: !lan && process.env.XIA_DESKTOP_APPS==='1',"
)

// Import halaman Application Manager

app =
  "import XiaApps from './XiaApps'\n" +
  app

app = patch(
  app,
  "  ['Agent', ListOrdered],",
  "  ['Agent', ListOrdered],\n" +
  "  ['Aplikasi', Monitor],"
)

app = patch(
  app,
  '  MessageCircle,',
  '  MessageCircle,\n  Monitor,'
)

// Tambahkan navigasi desktop

app = patch(
  app,
  '[0, 6, 5].map(nav)',
  '[0, 6, 5, 7].map(nav)'
)

// Tambahkan navigasi mobile

app = patch(
  app,
  '[0, 6, 5, 1, 2, 3, 4].map(nav)',
  '[0, 6, 5, 7, 1, 2, 3, 4].map(nav)'
)

// Routing halaman

app = patch(
  app,
  'page === 6 ? <XiaOrchestrator',
  'page === 7 ? ' +
  '<XiaApps data={data} request={request} busy={busy} error={error} /> ' +
  ': page === 6 ? <XiaOrchestrator'
)

// Mendukung response preview

app = patch(
  app,
  "return ['rag-find','tool-preview'].includes(body?.action)",
  "return ['rag-find','tool-preview','app-preview'].includes(body?.action)"
)

// Backup

const backup = path.join(
  os.homedir(),
  '.nala-local',
  'v9a-upgrade-' + Date.now()
)

fs.mkdirSync(
  backup,
  { recursive: true }
)

for (const f of files) {
  fs.copyFileSync(
    f,
    path.join(backup, f)
  )
}

// Validasi sintaks server

const check = path.join(
  backup,
  'check.mjs'
)

fs.writeFileSync(check, server)

execFileSync(
  process.execPath,
  ['--check', check],
  { stdio: 'inherit' }
)

// Simpan perubahan

try {
  fs.writeFileSync(files[0], server)
  fs.writeFileSync(files[1], app)
} catch (e) {
  for (const f of files) {
    fs.copyFileSync(
      path.join(backup, f),
      f
    )
  }

  throw e
}

console.log(
  'V9A terpasang. Backup: ' + backup
)