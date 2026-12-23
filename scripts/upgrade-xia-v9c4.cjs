const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const { execFileSync } =
  require('node:child_process')

function patch(s, re, replacement) {

  const matches = [
    ...s.matchAll(
      new RegExp(
        re.source,
        re.flags.replace('g', '') + 'g'
      )
    )
  ]

  if (matches.length !== 1) {
    throw Error(
      'Versi berbeda, belum diubah: ' + re.source
    )
  }

  return s.replace(re, replacement)
}

const files = [
  'backend/server.mjs',
  'src/App.js',
  'src/screens/XiaApps.js'
]

let [server, app, screen] = files.map(f =>
  fs.readFileSync(f, 'utf8')
    .replace(/\r\n/g, '\n')
)

if (
  server.includes('xia-office-files.mjs') ||
  screen.includes('XiaOfficeFiles')
) {
  throw Error('V9C4 sudah atau sebagian terpasang.')
}

// Import Office File Manager

server =
  "import {createOfficeFiles} from './tools/xia-office-files.mjs'\n" +
  server

server = patch(
  server,
  /const\s+office\s*=\s*createOffice\(officeRoot\)/,
  m => m + '\n  const officeFiles=createOfficeFiles(officeRoot)'
)

// Endpoint daftar dan buka dokumen

server = patch(
  server,
  /if\s*\(\s*\[\s*'office-word'\s*,\s*'office-excel'\s*,\s*'office-pptx'\s*\]\s*\.includes\(data\.action\)\s*\)\s*\{/,

  m => String.raw`if(data.action==='office-list'||data.action==='office-file-open'){

    const local=[
      '127.0.0.1',
      '::1',
      '::ffff:127.0.0.1'
    ].includes(req.socket.remoteAddress)

    const hostOK=/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(req.headers.host||'')

    if(!local||!hostOK||!office.state().enabled)
      fail('Dokumen Office hanya tersedia di laptop lokal.',403)

    if(data.action==='office-list')
      return json(200,{
        ...state(),
        officeFiles:officeFiles.list()
      })

    if(data.approved!==true||!state().apps?.enabled)
      fail('Membuka dokumen memerlukan izin aplikasi desktop.',403)

    await officeFiles.open(data.name)

    return json(200,state())
  }

  ` + m
)

// Mendukung respons Office File Manager

app = patch(
  app,
  /return\s+\[([^\]\n]+)\]\.includes\(body\?\.action\)/,

  (m, items) => {

    if (!items.includes("'app-preview'")) {
      throw Error('Pola request berbeda.')
    }

    return "return [" +
      items +
      ",'office-list'].includes(body?.action)"
  }
)

// Integrasi ke menu Aplikasi

screen =
  "import XiaOfficeFiles from './XiaOfficeFiles'\n" +
  screen

screen = patch(
  screen,
  /<\/ScrollView>/,

  `<XiaOfficeFiles
    data={data}
    request={request}
    busy={busy}
  />
  </ScrollView>`
)

// Backup source

const backup = path.join(
  os.homedir(),
  '.nala-local',
  'v9c4-upgrade-' + Date.now()
)

fs.mkdirSync(backup, { recursive: true })

for (const f of files) {
  const target = path.join(backup, f)

  fs.mkdirSync(path.dirname(target), {
    recursive: true
  })

  fs.copyFileSync(f, target)
}

// Validasi sebelum replacement

const check = path.join(backup, 'check.mjs')

fs.writeFileSync(check, server)

execFileSync(
  process.execPath,
  ['--check', check],
  { stdio: 'inherit' }
)

execFileSync(
  process.execPath,
  ['--check', 'backend/tools/xia-office-files.mjs'],
  { stdio: 'inherit' }
)

const parser = require('@babel/parser')

for (const code of [
  app,
  screen,
  fs.readFileSync(
    'src/screens/XiaOfficeFiles.js',
    'utf8'
  )
]) {
  parser.parse(code, {
    sourceType: 'module',
    plugins: ['jsx']
  })
}

// Terapkan perubahan dengan rollback

try {

  const next = [
    server,
    app,
    screen
  ]

  next.forEach((s, i) => {
    fs.writeFileSync(files[i], s)
  })

} catch (e) {

  for (const f of files) {
    fs.copyFileSync(
      path.join(backup, f),
      f
    )
  }

  throw e
}

console.log('V9C4 terpasang. Backup:', backup)