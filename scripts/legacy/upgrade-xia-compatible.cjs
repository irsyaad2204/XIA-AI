const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const crypto = require('node:crypto')
const { execFileSync } = require('node:child_process')

const root = process.cwd()
const sources = ['server.mjs','App.js','XiaChat.js']
const required = [
  ...sources,
  'xia-rag.mjs',
  'upgrade-xia-rag.cjs',
  'upgrade-xia-tools.cjs'
]

const read = (name)=>fs.readFileSync(
  path.join(root,name),'utf8'
).replace(/^\uFEFF/,'').replace(/\r\n/g,'\n')

const hash = (text)=>crypto.createHash('sha256')
  .update(text).digest('hex')

const expected = {
  'server.mjs':'331c85b1c70b1df95f21b357665374289024bca2d14f076db2a1d2b50b4826ff',
  'App.js':'975b872d2d9d8ed26a66ce8412984e8704f47c52ff864c7d926bd8a52a7d52b7',
  'XiaChat.js':'07862bdbf9a68f3931e0bb36c33b708c3e29be53086f23df6766d831744a000a'
}

for(const name of required){
  if(!fs.existsSync(path.join(root,name))||
     !fs.statSync(path.join(root,name)).size)
    throw Error('File belum tersedia atau kosong: '+name)
}

let [server,app,chat]=sources.map(read)

if(server.includes("from './xia-rag.mjs'")&&
   server.includes("from './xia-tools.mjs'")&&
   chat.includes('Cari referensi lokal')&&
   chat.includes('Mode alat proyek')&&
   fs.existsSync('xia-tools.mjs')){
  console.log('V3 dan V4 sudah terpasang.')
  process.exit(0)
}

for(const name of sources){
  if(hash(read(name))!==expected[name])
    throw Error('Source '+name+' berubah sejak ZIP dikirim. Tidak ada perubahan yang diterapkan.')
}

function fix(text,before,after){
  if(text.split(before).length!==2)
    throw Error('Format tidak sesuai: '+before.slice(0,90))

  return text.replace(before,()=>after)
}

// Normalisasi format server.
server=fix(server,
  "    const payload={\n      riwayat:[],\n      memory:context||'',\n      pesan:prompt.trim()\n    }",
  "    const payload={riwayat:[],memory:context||'',pesan:prompt.trim()}"
)

server=fix(server,
  "      db.exec('BEGIN')\n\n      try {\n        db.prepare('DELETE FROM tasks WHERE chatId=?')",
  "      db.exec('BEGIN')\n      try {\n        db.prepare('DELETE FROM tasks WHERE chatId=?')"
)

server=fix(server,
  "      db.exec('COMMIT')\n    }catch(e){\n      db.exec('ROLLBACK')\n      throw e\n    }\n  }\n\n  const all",
  "      db.exec('COMMIT')\n    }catch(e){db.exec('ROLLBACK');throw e}\n  }\n\n  const all"
)

// Normalisasi format antarmuka chat.
chat=fix(chat,
  "const consentKey=JSON.stringify([\n    active?.id,draft,context,turns.length,last?.status\n  ])",
  "const consentKey=JSON.stringify([active?.id,draft,context,turns.length,last?.status])"
)

chat=fix(chat,
  "setDraft('')\n    setWithMemory(false)\n    setApproved('')\n    setRemove(false)\n    setCopied('')",
  "setDraft('');setWithMemory(false);setApproved('');setRemove(false);setCopied('')"
)

chat=fix(chat,
  "  }\n\n  async function create",
  "  }\n  async function create"
)

chat=fix(chat,
  "consent:provider,\n      prompt:draft,\n      context\n    }",
  "consent:provider,prompt:draft,context}"
)

chat=fix(chat,
  "      <Text style={{fontWeight:'bold'}}>\n        Riwayat chat ({chats.length}/12)\n      </Text>",
  "    <Text style={{fontWeight:'bold'}}>Riwayat chat ({chats.length}/12)</Text>"
)

chat=fix(chat,
  "              <Text style={{fontWeight:'bold'}}>\n                XIA AI · {models[provider]}\n              </Text>",
  "          <Text style={{fontWeight:'bold'}}>XIA AI · {models[provider]}</Text>"
)

chat=fix(chat,
  "onChangeText={v=>{\n                setDraft(v)\n                setApproved('')\n              }}",
  "onChangeText={v=>{setDraft(v);setApproved('')}}"
)

chat=fix(chat,
  `            {!!data.memory&&(
              <Button active={withMemory} onPress={()=>{
                setWithMemory(!withMemory)
                setApproved('')
              }}>
                {withMemory?'Memory aktif':'Gunakan memory'}
              </Button>
            )}`,
  `        {!!data.memory&&<Button active={withMemory} onPress={()=>{
          setWithMemory(!withMemory);setApproved('')
        }}>
          {withMemory?'Memory aktif':'Gunakan memory'}
        </Button>}`
)

// Jalankan installer pada salinan sementara.
const stage=fs.mkdtempSync(
  path.join(os.tmpdir(),'xia-upgrade-')
)

const run=(args)=>execFileSync(
  process.execPath,
  args,
  {
    cwd:stage,
    stdio:'inherit'
  }
)

try{
  ;[server,app,chat].forEach((text,i)=>
    fs.writeFileSync(path.join(stage,sources[i]),text)
  )

  for(const name of required.slice(3)){
    fs.copyFileSync(
      path.join(root,name),
      path.join(stage,name)
    )
    run(['--check',name])
  }

  console.log('Uji pemasang V3 pada salinan...')
  run(['upgrade-xia-rag.cjs'])

  if(!fs.readFileSync(
    path.join(stage,'XiaChat.js'),'utf8'
  ).includes('Cari referensi lokal'))
    throw Error('V3 belum terpasang di salinan.')

  console.log('Uji pemasang V4 pada salinan...')
  run(['upgrade-xia-tools.cjs'])

  run(['--check','server.mjs'])
  run(['--check','xia-tools.mjs'])

  const serverOut=fs.readFileSync(
    path.join(stage,'server.mjs'),'utf8'
  )

  const chatOut=fs.readFileSync(
    path.join(stage,'XiaChat.js'),'utf8'
  )

  if(
    !serverOut.includes("from './xia-rag.mjs'")||
    !serverOut.includes("from './xia-tools.mjs'")||
    !chatOut.includes('Mode alat proyek')||
    !chatOut.includes('Cari referensi lokal')
  )
    throw Error('Verifikasi V3/V4 gagal.')

  // Pastikan source asli tidak berubah selama upgrade.
  for(const name of sources){
    if(hash(read(name))!==expected[name])
      throw Error('Source berubah saat upgrade: '+name)
  }

  const targets=[...sources,'xia-tools.mjs']

  const backup=path.join(
    os.homedir(),
    '.nala-local',
    'xia-compatible-backup-'+Date.now()
  )

  fs.mkdirSync(backup,{recursive:true})

  for(const name of targets){
    if(fs.existsSync(path.join(root,name)))
      fs.copyFileSync(
        path.join(root,name),
        path.join(backup,name),
        fs.constants.COPYFILE_EXCL
      )
  }

  const changed=[]

  try{
    for(const name of targets){
      changed.push(name)

      fs.copyFileSync(
        path.join(stage,name),
        path.join(root,name)
      )
    }
  }catch(e){
    for(const name of changed){
      const old=path.join(backup,name)

      if(fs.existsSync(old))
        fs.copyFileSync(old,path.join(root,name))
      else
        fs.rmSync(path.join(root,name),{force:true})
    }

    throw e
  }

  console.log('BERHASIL: XIA AI V3 + V4 terpasang.')
  console.log('Cadangan source asli:',backup)

}finally{
  fs.rmSync(stage,{
    recursive:true,
    force:true
  })
}