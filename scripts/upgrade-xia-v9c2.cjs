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
  office.includes('makeExcel') ||
  server.includes('office-excel')
) {
  throw Error(
    'V9C2 sudah atau sebagian terpasang.'
  )
}

// Hubungkan Excel dengan Office Manager

office =
  "import { makeExcel } from './xia-excel.mjs'\n" +
  office

office = patch(
  office,
  /async function saveWord\(id,\s*text\)\s*\{/,
  'async function saveDocument(id, text, make, ext) {'
)

office = patch(
  office,
  /const bytes\s*=\s*await makeWord\(text\)/,
  'const bytes = await make(text)'
)

office = patch(
  office,
  /'\.docx'/,
  "'.' + ext"
)

// Pertahankan Word dan tambahkan Excel

office = patch(
  office,
  /return\s*\{\s*state\s*,\s*saveWord\s*,?\s*\}/,

  `return {
    state,

    saveWord: (id,text)=>
      saveDocument(
        id,
        text,
        makeWord,
        'docx'
      ),

    saveExcel: (id,text)=>
      saveDocument(
        id,
        text,
        makeExcel,
        'xlsx'
      )
  }`
)

// Endpoint Office

server = patch(
  server,
  /if\s*\(data\.action\s*===\s*'office-word'\)\s*\{/,

  "if(['office-word','office-excel'].includes(data.action)){"
)

server = patch(
  server,
  /Ekspor Word hanya/,
  'Ekspor Office hanya'
)

server = patch(
  server,
  /await office\.saveWord\(\s*item\.id,\s*item\.answer\s*\)/,

  `if(data.action==='office-excel'){
    await office.saveExcel(
      item.id,
      item.answer
    )
  }else{
    await office.saveWord(
      item.id,
      item.answer
    )
  }`
)

// Tombol Excel di halaman hasil tugas

app = patch(
  app,
  /\{data\.office\?\.last\?\.id\s*===\s*detail\.id\s*&&\s*\(/,

  `{data.office?.enabled &&
    ['review','done'].includes(detail.status) && (

      <Btn
        active
        disabled={busy}
        on={()=>request({
          action:'office-excel',
          id:detail.id,
          approved:true
        })}
      >
        <T>Simpan Excel (.xlsx)</T>
      </Btn>

  )}

  {data.office?.last?.id===detail.id && (`
)

// Tombol Excel di halaman Chat

chat = patch(
  chat,
  /\{data\.office\?\.last\?\.id\s*===\s*t\.id\s*&&\s*\(/,

  `{data.office?.enabled &&
    !t.toolCall &&
    t.status==='review' && (

      <Button
        disabled={busy||waiting}
        onPress={()=>request({
          action:'office-excel',
          id:t.id,
          approved:true
        })}
      >
        Simpan Excel (.xlsx)
      </Button>

  )}

  {data.office?.last?.id===t.id && (`
)

// Backup file lama

const backup = path.join(
  os.homedir(),
  '.nala-local',
  'v9c2-upgrade-' + Date.now()
)

fs.mkdirSync(backup, {
  recursive: true
})

for (const f of files) {
  const dest = path.join(
    backup,
    f
  )

  fs.mkdirSync(
    path.dirname(dest),
    { recursive: true }
  )

  fs.copyFileSync(f, dest)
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
    'backend/tools/xia-excel.mjs'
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
  'V9C2 terpasang. Backup: ' +
  backup
)