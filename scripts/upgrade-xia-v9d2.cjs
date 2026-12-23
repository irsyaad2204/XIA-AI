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

  'backend/server.mjs',

  'src/App.js',

  'src/screens/XiaOfficeReader.js'

]

let [server, app, ui] =
  files.map(f =>
    fs.readFileSync(f, 'utf8')
      .replace(/\r\n/g, '\n')
  )

if (

  server.includes('xia-office-analysis.mjs') ||

  server.includes("'office-analyze'") ||

  app.includes("'office-analysis-preview'") ||

  ui.includes('XiaOfficeAnalysis')

) {

  throw Error(
    'V9D2 sudah atau sebagian terpasang.'
  )
}

// Import modul analisis

server =
  "import {buildOfficeAnalysis} from './tools/xia-office-analysis.mjs'\n" +
  server

// Mengembalikan ID chat yang baru dibuat

server = patch(

  server,

  /db\.prepare\(\s*(['"])INSERT INTO xia_threads VALUES\(\?,\?,\?,\?\)\1\s*\)\s*\.run\(\s*randomUUID\(\)\s*,\s*provider\s*,\s*(['"])Chat baru\2\s*,\s*now\(\)\s*\)\s*return\b/,

  `const createdId=randomUUID()

      db.prepare('INSERT INTO xia_threads VALUES(?,?,?,?)')
        .run(createdId,provider,'Chat baru',now())

      return createdId`

)

// Menambahkan action Office Analysis

server = patch(

  server,

  /if\s*\(data\.action\s*===\s*'office-list'\s*\|\|\s*data\.action\s*===\s*'office-file-open'\s*\|\|\s*data\.action\s*===\s*'office-read'\s*\)\s*\{/,

  "if(['office-list','office-file-open','office-read','office-analysis-preview','office-analyze'].includes(data.action)){"

)

// Integrasi dengan sistem chat

server = patch(

  server,

  /if\s*\(data\.action\s*===\s*'office-read'\s*\)\s*\{/,

  m => `if(

    data.action==='office-analysis-preview'||

    data.action==='office-analyze'

  ){

    if(data.approved!==true)
      fail('Analisis dokumen memerlukan persetujuan.',403)

    const plan=buildOfficeAnalysis(

      await officeFiles.read(data.name),

      data.mode,

      data.instruction

    )

    if(data.action==='office-analysis-preview')

      return json(200,{

        ...state(),

        officeAnalysis:plan

      })

    if(
      data.prompt!==plan.prompt||
      data.truncated!==plan.truncated
    )

      fail('Dokumen atau instruksi berubah. Tinjau ulang.')

    if(!online)

      fail('Jalankan Ollama terlebih dahulu.')

    const id=chatAction({

      action:'chat-new',

      provider:'local'

    })

    try{

      chatAction({

        action:'chat-send',

        id,

        provider:'local',

        consent:'local',

        prompt:plan.prompt,

        context:'',

        references:[],

        toolMode:false

      })

    }catch(e){

      chatAction({

        action:'chat-remove',

        id,

        provider:'local'

      })

      throw e
    }

    return json(200,state())

  }

  ` + m
)

// Mendukung respons preview analisis

app = patch(

  app,

  /return\s+\[([^\]\n]+)\]\.includes\(body\?\.action\)/,

  (m, items) => {

    if (!items.includes("'office-read'")) {

      throw Error(
        'Pola request berbeda.'
      )

    }

    return "return [" +

      items +

      ",'office-analysis-preview'].includes(body?.action)"
  }
)

// Integrasi UI Office Reader

ui =
  "import XiaOfficeAnalysis from './XiaOfficeAnalysis'\n" +
  ui

ui = patch(

  ui,

  /Isi tidak dikirim ke model AI\.\s*<\/Text>/,

  `Pratinjau tidak dikirim otomatis ke model AI.

      </Text>

      <XiaOfficeAnalysis

        file={file}

        request={request}

        disabled={disabled||loading}

      />`
)

// Backup source

const backup = path.join(

  os.homedir(),

  '.nala-local',

  'v9d2-upgrade-' + Date.now()

)

fs.mkdirSync(backup, {
  recursive: true
})

for (const f of files) {

  const target = path.join(backup, f)

  fs.mkdirSync(path.dirname(target), {
    recursive: true
  })

  fs.copyFileSync(f, target)

}

// Validasi backend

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

// Memastikan fungsi export tersedia

execFileSync(

  process.execPath,

  [

    '--input-type=module',

    '-e',

    "import {buildOfficeAnalysis} from './backend/tools/xia-office-analysis.mjs'; if(typeof buildOfficeAnalysis!=='function')process.exit(1)"

  ],

  { stdio: 'inherit' }

)

// Validasi frontend

for (const s of [

  app,

  ui,

  fs.readFileSync(
    'src/screens/XiaOfficeAnalysis.js',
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

// Replacement dan rollback

try {

  const next = [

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

  'V9D2 terpasang. Backup:',

  backup

)