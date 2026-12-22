const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const { execFileSync } =
  require('node:child_process')

const files = [
  'backend/server.mjs',
  'src/App.js',
  'src/screens/XiaChat.js'
]

const read = f =>
  fs.readFileSync(f, 'utf8')
    .replace(/\r\n/g, '\n')

function patch(s, regex, value) {
  const matches = [
    ...s.matchAll(
      new RegExp(regex.source, 'g')
    )
  ]

  if (matches.length !== 1) {
    throw Error(
      'Versi berbeda; file belum diubah: ' +
      regex.source
    )
  }

  return s.replace(
    regex,
    () => value
  )
}

let [server, app, chat] = files.map(read)

if (server.includes('createOffice')) {
  throw Error('V9C1 sudah terpasang.')
}

execFileSync(
  process.execPath,
  [
    '--check',
    'backend/tools/xia-office.mjs'
  ],
  { stdio: 'inherit' }
)

// Import Office Manager

server =
  "import { createOffice } from './tools/xia-office.mjs'\n" +
  server

// Konfigurasi folder

server = patch(
  server,
  /  desktopApps\s*=\s*false\s*,/,
  '  desktopApps=false,\n  officeRoot="",'
)

// Inisialisasi Office

server = patch(
  server,
  /  const db = new DatabaseSync\(path\)/,
  '  const db = new DatabaseSync(path)\n' +
  '  const office = createOffice(officeRoot)'
)

// Tambahkan state Office

server = patch(
  server,
  /      writer: writer\.state\(\),/,
  '      writer: writer.state(),\n' +
  '      office: office.state(),'
)

// Endpoint ekspor Word

server = patch(
  server,
  /          if\(data\.action==='app-preview'\|\|data\.action==='app-open'\)\{/,

  String.raw`          if(data.action==='office-word'){

            const local=[
              '127.0.0.1',
              '::1',
              '::ffff:127.0.0.1'
            ].includes(req.socket.remoteAddress)

            const hostOK=/^(127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/i.test(req.headers.host||'')

            if(
              !local ||
              !hostOK ||
              !office.state().enabled ||
              data.approved!==true
            ){
              fail(
                'Ekspor Word hanya dengan persetujuan di laptop lokal.',
                403
              )
            }

            if(typeof data.id!=='string')
              fail('ID hasil tidak valid.')

            const item=db.prepare(
              'SELECT id,answer,status,chatId FROM tasks WHERE id=?'
            ).get(data.id)

            if(
              !item ||
              !['review','done'].includes(item.status) ||
              !item.answer?.trim()
            ){
              fail('Draf belum tersedia.',404)
            }

            if(
              item.chatId &&
              (
                parseToolCall(item.answer) ||
                parseWriteCall(item.answer) ||
                parseCheckCall(item.answer)
              )
            ){
              fail(
                'Analisis hasil alat dahulu sebelum membuat dokumen.'
              )
            }

            await office.saveWord(
              item.id,
              item.answer
            )

            return json(200,state())
          }

          if(data.action==='app-preview'||data.action==='app-open'){`
)

// Hubungkan dengan .env

server = patch(
  server,
  /    desktopApps:\s*!lan\s*&&\s*process\.env\.XIA_DESKTOP_APPS\s*===\s*'1',/,

  "    desktopApps: !lan && process.env.XIA_DESKTOP_APPS==='1',\n" +
  "    officeRoot: lan ? '' : (process.env.XIA_OFFICE_ROOT || ''),"
)

// Tombol Word pada hasil tugas

app = patch(
  app,
  /<RichAnswer\s+text=\{detail\.answer\}\s*\/>/,

  `<RichAnswer text={detail.answer} />

  {data.office?.enabled &&
    ['review','done'].includes(detail.status) && (
      <Btn
        active
        disabled={busy}
        on={()=>request({
          action:'office-word',
          id:detail.id,
          approved:true
        })}
      >
        <T>Simpan Word (.docx)</T>
      </Btn>
  )}

  {data.office?.last?.id===detail.id && (
    <T selectable c={sub}>
      Tersimpan di: {data.office.last.path}
    </T>
  )}`
)

// Tombol Word pada Chat

chat = patch(
  chat,
  /<RichAnswer\s+text=\{t\.answer\}\s*\/>/,

  `<RichAnswer text={t.answer}/>

  {data.office?.enabled &&
    !t.toolCall &&
    t.status==='review' && (

    <Button
      disabled={busy||waiting}
      onPress={()=>request({
        action:'office-word',
        id:t.id,
        approved:true
      })}
    >
      Simpan Word (.docx)
    </Button>

  )}

  {data.office?.last?.id===t.id && (
    <Text
      selectable
      style={{
        color:'#087e91',
        fontSize:12
      }}
    >
      Tersimpan di: {data.office.last.path}
    </Text>
  )}`
)

// Backup file sebelumnya

const backup = path.join(
  os.homedir(),
  '.nala-local',
  'v9c1-upgrade-' + Date.now()
)

fs.mkdirSync(backup, {
  recursive: true
})

for (const f of files) {
  const to = path.join(backup, f)

  fs.mkdirSync(
    path.dirname(to),
    { recursive: true }
  )

  fs.copyFileSync(f, to)
}

// Validasi server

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
  files.forEach((f, i) =>
    fs.writeFileSync(
      f,
      [server, app, chat][i]
    )
  )

} catch (e) {
  files.forEach(f =>
    fs.copyFileSync(
      path.join(backup, f),
      f
    )
  )

  throw e
}

console.log(
  'V9C1 terpasang. Backup: ' + backup
)