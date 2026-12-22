import fs from 'node:fs'
import path from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'

const fail=(message)=>{
  throw Object.assign(Error(message),{status:400})
}

const extensions=new Set(
  '.js .jsx .ts .tsx .mjs .cjs .json .md .txt .py .java .kt .dart .html .css .php .sql .vue .svelte .go .rs .xml .yaml .yml'.split(' ')
)

const blocked=/^(?:node_modules|dist|build|vendor|coverage|target|secrets?|credentials?|private|certs?|keys?|__pycache__|firebase-adminsdk.*)$/i
const sensitive=/(?:^|[._-])(?:secret|credentials?|password|token|private|key|keystore|service.?account|adminsdk|authdata|env)(?:[._-]|$)/i
const reserved=/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i

function safeName(s){
  return !!s&&!s.startsWith('.')&&!s.endsWith('.')&&!s.endsWith(' ')&&
    !/[\\/:*?"<>|\x00-\x1f]/.test(s)&&
    !blocked.test(s)&&!sensitive.test(s)&&!reserved.test(s)
}

function parts(p){
  if(typeof p!=='string'||p.length>240)
    fail('Path tool tidak valid.')

  if(p==='.') return []

  const a=p.split('/')

  if(!a.every(safeName))
    fail('Path dilarang. Gunakan path relatif di folder proyek.')

  return a
}

function allowedFile(name){
  return safeName(name)&&
    extensions.has(path.extname(name).toLowerCase())&&
    !/^(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/i.test(name)
}

export function parseToolCall(text){
  if(typeof text!=='string'||text.length>1200) return null

  try{
    const clean=text.trim().replace(
      /^\x60\x60\x60(?:json)?\s*\n([\s\S]*?)\n\x60\x60\x60$/i,'$1'
    )

    const c=JSON.parse(clean)

    if(!c||typeof c!=='object'||Array.isArray(c))
      return null

    const names=Object.keys(c)

    if(c.tool==='list_files'){
      if(names.some(k=>!['tool','path'].includes(k))) return null

      parts(c.path)

      return {tool:'list_files',path:c.path}
    }

    if(c.tool==='read_file'){
      if(names.some(k=>!['tool','path','start','lines'].includes(k)))
        return null

      const a=parts(c.path)

      if(!a.length||!allowedFile(a.at(-1))) return null

      const start=c.start??1,lines=c.lines??40

      if(!Number.isSafeInteger(start)||start<1||start>100000||
         !Number.isSafeInteger(lines)||lines<1||lines>60)
        return null

      return {
        tool:'read_file',
        path:c.path,
        start,
        lines
      }
    }
  }catch{}

  return null
}

const equal=(a,b)=>process.platform==='win32'
  ?a.toLowerCase()===b.toLowerCase()
  :a===b

function bounded(text,max=2300){
  if(Buffer.byteLength(text)<=max) return text

  let out=''

  for(const ch of text){
    if(Buffer.byteLength(out+ch)>max-30) break
    out+=ch
  }

  return out+'\n[Potongan dibatasi]'
}

export function createProjectTools(folder=''){
  let root=''

  if(folder){
    if(!path.isAbsolute(folder))
      fail('XIA_PROJECT_ROOT harus path absolut.')

    try{
      root=fs.realpathSync(folder)

      if(!fs.statSync(root).isDirectory()) throw Error()

    }catch{
      fail('XIA_PROJECT_ROOT tidak dapat dibaca. Periksa folder proyek.')
    }

    if(equal(root,path.parse(root).root)||
       equal(root,fs.realpathSync(homedir()))||
       root.split(path.sep).some(s=>s==='.nala-local'||s==='.git'))
      fail('Pilih folder proyek khusus, bukan seluruh drive atau folder pengguna.')
  }

  function resolvePath(rel){
    if(!root) fail('Tool proyek belum aktif.')

    if(!equal(fs.realpathSync(root),root))
      fail('Folder proyek berubah. Restart server.')

    let current=root

    for(const p of parts(rel)){
      current=path.join(current,p)

      const st=fs.lstatSync(current)

      if(st.isSymbolicLink()||!equal(fs.realpathSync(current),current))
        fail('Symlink atau junction tidak diizinkan.')
    }

    return current
  }

  function execute(call){
    const c=parseToolCall(JSON.stringify(call))
    if(!c) fail('Tool call tidak valid.')

    try{
      const file=resolvePath(c.path)

      if(c.tool==='list_files'){
        if(!fs.statSync(file).isDirectory())
          fail('Path bukan folder.')

        const entries=[]
        const dir=fs.opendirSync(file)

        let scanned=0,more=false

        try{
          for(let ent; (ent=dir.readSync());){
            if(++scanned>500||entries.length===40){
              more=true
              break
            }

            if(!safeName(ent.name)||ent.isSymbolicLink())
              continue

            if(ent.isDirectory()||(ent.isFile()&&allowedFile(ent.name)))
              entries.push(ent.name+(ent.isDirectory()?'/':''))
          }

        }finally{
          dir.closeSync()
        }

        return {
          call:c,
          text:bounded(
            entries.sort().join('\n')||
            '(Folder kosong atau tidak ada file yang diizinkan)'
          )+(more?'\n[Daftar dibatasi]':'')
        }
      }

      const st=fs.lstatSync(file)

      if(!st.isFile()||st.nlink!==1||st.size>128*1024)
        fail('File tidak diizinkan atau melebihi 128 KB.')

      const fd=fs.openSync(
        file,
        fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)
      )

      try{
        const opened=fs.fstatSync(fd)

        if(!opened.isFile()||opened.nlink!==1||opened.size>128*1024||
           opened.dev!==st.dev||opened.ino!==st.ino||
           !equal(resolvePath(c.path),file))
          fail('File berubah saat dibuka.')

        const buffer=Buffer.alloc(opened.size+1)
        const n=fs.readSync(fd,buffer,0,buffer.length,0)

        if(n>opened.size)
          fail('File berubah saat dibaca.')

        const text=new TextDecoder('utf-8',{fatal:true})
          .decode(buffer.subarray(0,n))

        if(text.includes('\0'))
          fail('File bukan teks.')

        // Penyaring tambahan, bukan detektor semua rahasia.
        if(/-----BEGIN [^-]*PRIVATE KEY-----|(?:api[_-]?key|password|secret|access[_-]?token)\s*[:=]\s*["'][^"']{8,}["']/i.test(text))
          fail('File mungkin mengandung kredensial. Buat salinan tanpa rahasia.')

        const rows=text.split(/\r?\n/)

        if(c.start>rows.length)
          fail('Nomor baris di luar file.')

        return {
          call:c,
          text:bounded(
            rows.slice(c.start-1,c.start-1+c.lines)
              .map((s,i)=>(c.start+i)+': '+s)
              .join('\n')
          ),
          totalLines:rows.length
        }

      }finally{
        fs.closeSync(fd)
      }

    }catch(e){
      if(e.status) throw e
      fail('File atau folder tidak tersedia atau tidak dapat dibaca.')
    }
  }

  const previews=new Map()

  function preview(thread,turn,call){
    const result=execute(call)

    const item={
      id:randomUUID(),
      turn,
      result,
      expires:Date.now()+10*60*1000
    }

    previews.set(thread,item)

    return {
      id:item.id,
      turn,
      result
    }
  }

  function get(thread,turn,id){
    const p=previews.get(thread)

    if(!p||p.id!==id||p.turn!==turn||p.expires<Date.now())
      fail('Preview kedaluwarsa atau bukan milik chat ini. Jalankan tool lagi.')

    return p.result
  }

  const clear=thread=>previews.delete(thread)

  return {
    enabled:!!root,
    preview,
    get,
    clear,
    execute
  }
}
