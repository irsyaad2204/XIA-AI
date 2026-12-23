const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const { execFileSync } =
  require('node:child_process')

const files = [
  'backend/tools/xia-office.mjs',
  'backend/server.mjs',
  'src/App.js',
  'src/screens/XiaChat.js'
]

const read = f =>
  fs.readFileSync(f, 'utf8')
    .replace(/\r\n/g, '\n')

function patch(s, re, value) {
  const matches = [
    ...s.matchAll(
      new RegExp(re.source, 'g')
    )
  ]

  if (matches.length !== 1) {
    throw Error(
      'Versi berbeda; belum diubah: ' +
      re.source
    )
  }

  return s.replace(
    re,
    () => value
  )
}

let [
  office,
  server,
  app,
  chat
] = files.map(read)

if (
  office.includes('makePowerPoint') ||
  server.includes('office-pptx')
) {
  throw Error(
    'V9C3 sudah atau sebagian terpasang.'
  )
}

// Tambahkan generator PowerPoint

office =
  "import { makePowerPoint } from './xia-powerpoint.mjs'\n" +
  office

office = patch(
  office,
  /return\s*\{\s*state\s*,\s*saveWord:/,

  `return {
    state,

    savePowerPoint: (id,text)=>
      saveDocument(
        id,
        text,
        makePowerPoint,
        'pptx'
      ),

    saveWord:`
)

// Tambahkan endpoint PowerPoint

server = patch(
  server,

  /\[\s*'office-word'\s*,\s*'office-excel'\s*\]/,

  "['office-word','office-excel','office-pptx']"
)

server = patch(
  server,

  /if\s*\(data\.action\s*===\s*'office-excel'\)\s*\{/,

  `if(data.action==='office-pptx'){

    await office.savePowerPoint(
      item.id,
      item.answer
    )

  }else if(data.action==='office-excel'){`
)

// Tombol PowerPoint pada hasil tugas

app = patch(
  app,

  /\{data\.office\?\.last\?\.id\s*===\s*detail\.id\s*&&\s*\(/,

  `{data.office?.enabled &&
    ['review','done'].includes(detail.status) && (

    <Btn
      active
      disabled={busy}
      on={()=>request({
        action:'office-pptx',
        id:detail.id,
        approved:true
      })}
    >
      <T>Simpan PowerPoint (.pptx)</T>
    </Btn>

  )}

  {data.office?.last?.id===detail.id && (`
)

// Tombol PowerPoint pada Chat

chat = patch(
  chat,

  /\{data\.office\?\.last\?\.id\s*===\s*t\.id\s*&&\s*\(/,

  `{data.office?.enabled &&
    !t.toolCall &&
    t.status==='review' && (

    <Button
      disabled={busy||waiting}
      onPress={()=>request({
        action:'office-pptx',
        id:t.id,
        approved:true
      })}
    >
      Simpan PowerPoint (.pptx)
    </Button>

  )}

  {data.office?.last?.id===t.id && (`
)

// Backup source

const backup = path.join(
  os.homedir(),
  '.nala-local',
  'v9c3-upgrade-' + Date.now()
)

fs.mkdirSync(backup, {
  recursive: true
})

for (const f of files) {
  const to = path.join(
    backup,
    f
  )

  fs.mkdirSync(
    path.dirname(to),
    { recursive: true }
  )

  fs.copyFileSync(f, to)
}

// Validasi sintaks

const next = [
  office,
  server,
  app,
  chat
]

for (let i = 0; i < 2; i++) {
  const check = path.join(
    backup,
    'check' + i + '.mjs'
  )

  fs.writeFileSync(
    check,
    next[i]
  )

  execFileSync(
    process.execPath,
    ['--check', check],
    { stdio: 'inherit' }
  )
}

execFileSync(
  process.execPath,
  [
    '--check',
    'backend/tools/xia-powerpoint.mjs'
  ],
  { stdio: 'inherit' }
)

// Simpan perubahan

try {
  files.forEach((f, i) =>
    fs.writeFileSync(
      f,
      next[i]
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
  'V9C3 terpasang. Backup: ' +
  backup
)