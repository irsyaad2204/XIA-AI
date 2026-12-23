const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const { execFileSync } =
  require('node:child_process')

const parser = require('@babel/parser')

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
  'src/screens/XiaOfficeFiles.js'
]

let [manager, server, app, ui] = files.map(f =>
  fs.readFileSync(f, 'utf8')
    .replace(/\r\n/g, '\n')
)

if (
  manager.includes('xia-office-reader.mjs') ||
  server.includes("'office-read'") ||
  app.includes("'office-read'") ||
  ui.includes('XiaOfficeReader')
) {

  throw Error(
    'V9D1 sudah atau sebagian terpasang.'
  )
}

// Integrasi Office Reader

manager =
  "import {readOfficeDocument} from './xia-office-reader.mjs'\n" +
  manager

manager = patch(

  manager,

  /return\s*\{\s*list\s*,\s*open\s*\}/,

  `async function read(name){

    const r=root()

    if(!r)
      fail('Folder Office belum tersedia.',404)

    const {target,st}=file(r,name)

    if(st.size>2*1024*1024)
      fail('Dokumen melebihi 2 MB.')

    const fd=fs.openSync(target,'r')

    let bytes

    try{

      const buf=Buffer.alloc(2*1024*1024+1)
      let size=0

      while(size<buf.length){

        const n=fs.readSync(
          fd,
          buf,
          size,
          buf.length-size,
          null
        )

        if(!n)break

        size+=n
      }

      bytes=buf.subarray(0,size)

    }finally{

      fs.closeSync(fd)

    }

    return readOfficeDocument(name,bytes)
  }

  return {list,open,read}`

)

// Menambahkan endpoint pembacaan

server = patch(

  server,

  /data\.action\s*===\s*'office-file-open'\s*\)/,

  m => m.slice(0, -1) +
    "||data.action==='office-read')"

)

server = patch(

  server,

  /if\s*\(data\.approved\s*!==\s*true\s*\|\|\s*!state\(\)\.apps\?\.enabled\s*\)/,

  m => `if(data.action==='office-read'){

    if(data.approved!==true)
      fail('Pembacaan memerlukan persetujuan.',403)

    return json(200,{
      ...state(),
      officeRead:await officeFiles.read(data.name)
    })

  }

  ` + m
)

// Mendukung respons office-read

app = patch(

  app,

  /return\s+\[([^\]\n]+)\]\.includes\(body\?\.action\)/,

  (m, items) => {

    if (!items.includes("'office-list'")) {
      throw Error('Pola request berbeda.')
    }

    return "return [" +
      items +
      ",'office-read'].includes(body?.action)"

  }
)

// Menambahkan komponen reader

ui =
  "import XiaOfficeReader from './XiaOfficeReader'\n" +
  ui

ui = patch(

  ui,

  /\{selected\?\.name\s*===\s*f\.name\s*\?/,

  m => `<XiaOfficeReader
    file={f}
    request={request}
    disabled={disabled}
  />

  ` + m

)

// Backup

const backup = path.join(
  os.homedir(),
  '.nala-local',
  'v9d1-upgrade-' + Date.now()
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

// Memeriksa sintaks backend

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

// Memastikan export backend tersedia

execFileSync(

  process.execPath,

  [
    '--input-type=module',
    '-e',
    "import {readOfficeDocument} from './backend/tools/xia-office-reader.mjs'; if(typeof readOfficeDocument!=='function')process.exit(1)"
  ],

  { stdio: 'inherit' }

)

// Validasi file frontend

for (const s of [
  app,
  ui,
  fs.readFileSync(
    'src/screens/XiaOfficeReader.js',
    'utf8'
  )
]) {

  if (!s.trim()) {
    throw Error('File UI kosong.')
  }

  parser.parse(s, {
    sourceType: 'module',
    plugins: ['jsx']
  })
}

// Replacement dan rollback

try {

  const next = [
    manager,
    server,
    app,
    ui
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

console.log(
  'V9D1 terpasang. Backup:',
  backup
)