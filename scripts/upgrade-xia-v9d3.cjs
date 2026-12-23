const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const { execFileSync } =
  require('node:child_process')

const parser =
  require('@babel/parser')

function patch(s, re, replacement) {

  const matches = [

    ...s.matchAll(
      new RegExp(re.source, 'g')
    )

  ]

  if (matches.length !== 1) {

    throw Error(

      'Versi berbeda, tidak diubah: ' +

      re.source

    )

  }

  return s.replace(re, replacement)

}

const files = [

  'backend/tools/xia-office-files.mjs',

  'backend/server.mjs',

  'src/App.js',

  'src/screens/XiaOfficeReader.js'

]

let [manager, server, app, ui] =

  files.map(f =>

    fs.readFileSync(f, 'utf8')

      .replace(/\r\n/g, '\n')

  )

if (

  manager.includes('xia-word-editor.mjs') ||

  server.includes("'office-word-preview'") ||

  app.includes("'office-word-preview'") ||

  ui.includes('XiaWordEditor')

) {

  throw Error(
    'V9D3 sudah atau sebagian terpasang.'
  )

}

// Import revisi dokumen Word

manager =

  "import {prepareWordRevision} from './xia-word-editor.mjs'\n" +

  "import {randomUUID as revisionUUID} from 'node:crypto'\n" +

  manager

// Menggunakan kembali pembacaan file
// yang sudah dibatasi ukurannya

manager = patch(

  manager,

  /async\s+function\s+read\(name\)\s*\{/,

  'function readBytes(name){'

)

manager = patch(

  manager,

  /return\s+readOfficeDocument\(name,bytes\)\s*\}/,

  `return {bytes}
  }

  async function read(name){

    return readOfficeDocument(
      name,
      readBytes(name).bytes
    )

  }

  async function revision(name,oldText,newText){

    if(
      typeof name!=='string'||
      !name.endsWith('.docx')
    )

      fail('Revisi hanya mendukung dokumen Word.')

    return prepareWordRevision(

      readBytes(name).bytes,

      oldText,

      newText

    )

  }

  async function wordPreview(name,oldText,newText){

    const {before,after,fingerprint}=
      await revision(name,oldText,newText)

    return {before,after,fingerprint}

  }

  async function wordSave(name,oldText,newText,fingerprint){

    const plan=
      await revision(name,oldText,newText)

    if(
      typeof fingerprint!=='string'||
      fingerprint!==plan.fingerprint
    )

      fail('Dokumen atau teks berubah. Tinjau ulang.')

    const r=root()

    if(!r)

      fail('Folder Office belum tersedia.',404)

    const saved=

      'XIA-'+

      Date.now()+

      '-'+

      revisionUUID().slice(0,8)+

      '.docx'

    const dest=path.join(r,saved)

    const fd=fs.openSync(dest,'wx')

    try{

      fs.writeFileSync(fd,plan.output)

    }catch(e){

      try{

        fs.closeSync(fd)

      }finally{

        fs.rmSync(dest,{force:true})

      }

      throw e

    }

    fs.closeSync(fd)

    return {
      name:saved,
      ext:'docx'
    }

  }`

)

manager = patch(

  manager,

  /return\s*\{\s*list\s*,\s*open\s*,\s*read\s*\}/,

  'return {list,open,read,wordPreview,wordSave}'

)

// Menambahkan endpoint preview dan save

server = patch(

  server,

  /\[\s*'office-list'\s*,\s*'office-file-open'\s*,\s*'office-read'\s*,\s*'office-analysis-preview'\s*,\s*'office-analyze'\s*\]/,

  "['office-list','office-file-open','office-read','office-analysis-preview','office-analyze','office-word-preview','office-word-save']"

)

server = patch(

  server,

  /if\s*\(\s*data\.action\s*===\s*'office-analysis-preview'\s*\|\|\s*data\.action\s*===\s*'office-analyze'\s*\)\s*\{/,

  m => `if(

    data.action==='office-word-preview'||

    data.action==='office-word-save'

  ){

    if(data.approved!==true)

      fail('Revisi membutuhkan persetujuan.',403)

    if(data.action==='office-word-preview'){

      return json(200,{

        ...state(),

        officeRevision:
          await officeFiles.wordPreview(

            data.name,

            data.oldText,

            data.newText

          )

      })

    }

    return json(200,{

      ...state(),

      officeSaved:
        await officeFiles.wordSave(

          data.name,

          data.oldText,

          data.newText,

          data.fingerprint

        )

    })

  }

  ` + m

)

// Integrasi respons frontend

app = patch(

  app,

  /return\s+\[([^\]\n]+)\]\.includes\(body\?\.action\)/,

  (m, items) => {

    if (!items.includes("'office-analysis-preview'")) {

      throw Error(
        'Pola request berbeda.'
      )

    }

    return "return [" +

      items +

      ",'office-word-preview','office-word-save'].includes(body?.action)"

  }

)

// Menambahkan Word Editor pada Office Reader

ui =

  "import XiaWordEditor from './XiaWordEditor'\n" +

  ui

ui = patch(

  ui,

  /<XiaOfficeAnalysis\b/,

  `<XiaWordEditor

    file={file}

    request={request}

    disabled={disabled||loading}

  />

  <XiaOfficeAnalysis`

)

// Backup source

const backup = path.join(

  os.homedir(),

  '.nala-local',

  'v9d3-upgrade-' + Date.now()

)

fs.mkdirSync(backup, {
  recursive: true
})

for (const f of files) {

  const target = path.join(
    backup,
    f
  )

  fs.mkdirSync(
    path.dirname(target),
    { recursive: true }
  )

  fs.copyFileSync(f, target)

}

// Validasi backend

for (const [i, code] of
  [manager, server].entries()) {

  const check = path.join(

    backup,

    'check' + i + '.mjs'

  )

  fs.writeFileSync(check, code)

  execFileSync(

    process.execPath,

    ['--check', check],

    { stdio: 'inherit' }

  )

}

// Validasi fungsi export

execFileSync(

  process.execPath,

  [

    '--input-type=module',

    '-e',

    "import {prepareWordRevision} from './backend/tools/xia-word-editor.mjs'; if(typeof prepareWordRevision!=='function')process.exit(1)"

  ],

  { stdio: 'inherit' }

)

// Validasi JSX

for (const s of [

  app,

  ui,

  fs.readFileSync(
    'src/screens/XiaWordEditor.js',
    'utf8'
  )

]) {

  if (!s.trim()) {

    throw Error(
      'File UI kosong.'
    )

  }

  parser.parse(s, {

    sourceType: 'module',

    plugins: ['jsx']

  })

}

// Terapkan perubahan

try {

  const next = [
    manager,
    server,
    app,
    ui
  ]

  next.forEach((s, i) => {

    fs.writeFileSync(
      files[i],
      s
    )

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

console.log(

  'V9D3 terpasang. Backup:',

  backup

)