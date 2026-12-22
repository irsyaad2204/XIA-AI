const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync } = require('node:child_process')
const { parse } = require('@babel/parser')

const jsx = s => parse(s, {
  sourceType: 'module',
  plugins: ['jsx']
})

function patch(s, a, b) {
  const n = s.split(a).length - 1

  if (n === 1) {
    return s.replace(a, () => b)
  }

  if (n > 1) {
    throw Error('Pola ganda: ' + a.slice(0, 100))
  }

  const pos = []
  let flat = ''

  for (let i = 0; i < s.length; i++) {
    if (!/\s/.test(s[i])) {
      pos.push(i)
      flat += s[i]
    }
  }

  const key = a.replace(/\s/g, '')
  const at = flat.indexOf(key)

  if (
    !key ||
    at < 0 ||
    flat.indexOf(key, at + 1) >= 0
  ) {
    throw Error(
      'Versi berbeda. Tidak diubah: ' + a.slice(0, 100)
    )
  }

  return (
    s.slice(0, pos[at]) +
    b.trim() +
    s.slice(pos[at + key.length - 1] + 1)
  )
}

function patchRunButton(s) {
  const found = []

  function visit(n) {
    if (!n || typeof n !== 'object') return

    if (
      n.type === 'JSXElement' &&
      n.openingElement.name.name === 'Button' &&
      n.closingElement &&
      n.openingElement.attributes.some(x =>
        x.type === 'JSXAttribute' &&
        x.name.name === 'onPress' &&
        x.value?.type === 'JSXExpressionContainer' &&
        x.value.expression.type === 'Identifier' &&
        x.value.expression.name === 'runTool'
      )
    ) {
      found.push(n)
    }

    for (const k of Object.keys(n)) {
      if (
        k === 'loc' ||
        k === 'tokens' ||
        k === 'comments'
      ) continue

      const v = n[k]

      if (Array.isArray(v)) {
        v.forEach(visit)
      } else if (v && typeof v === 'object') {
        visit(v)
      }
    }
  }

  visit(jsx(s))

  if (found.length !== 1) {
    throw Error(
      'Tombol runTool tidak ditemukan secara unik. File tidak diubah.'
    )
  }

  const n = found[0]

  return (
    s.slice(0, n.openingElement.end) +
    "{['create_file','replace_text'].includes(t.toolCall.tool)?'Tinjau perubahan':'Setujui baca lokal'}" +
    s.slice(n.closingElement.start)
  )
}

const load = f =>
  fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')

let server = load('server.mjs')
let chat = load('XiaChat.js')

if (server.includes("from './xia-write.mjs'")) {
  throw Error('V5 sudah terpasang.')
}

execFileSync(
  process.execPath,
  ['--check', 'xia-write.mjs'],
  { stdio: 'inherit' }
)

// ====================================
// IMPORT WRITER
// ====================================

server = patch(
  server,
  "import { createProjectTools, parseToolCall } from './xia-tools.mjs'",
  "import { createProjectTools, parseToolCall } from './xia-tools.mjs'\nimport { createWriter, parseWriteCall } from './xia-write.mjs'"
)

server = patch(
  server,
  "  projectRoot='',",
  "  projectRoot='',\n  writeRoot='',"
)

server = patch(
  server,
  '  const project = createProjectTools(projectRoot)',
  '  const project = createProjectTools(projectRoot)\n  const writer = createWriter(writeRoot)'
)

server = patch(
  server,
  '      projectTools: project.enabled,',
  '      projectTools: project.enabled,\n      writer: writer.state(),'
)

// ====================================
// TOOL CALL
// ====================================

server = patch(
  server,
  '?parseToolCall(row.answer):null,',
  '? (parseToolCall(row.answer)||(p.writeAllowed===true?parseWriteCall(row.answer):null)):null,'
)

server = patch(
  server,
  '        payload.toolMode=true',
  "        payload.toolMode=true\n        payload.writeAllowed=writer.enabled&&provider==='local'"
)

// ====================================
// SYSTEM PROMPT
// ====================================

server = patch(
  server,
  'Jangan meminta rahasia, shell, atau modifikasi.',
  'Jangan meminta rahasia atau shell. Jika writeAllowed true, kamu juga boleh mengusulkan create_file dengan path dan content, atau replace_text dengan path, oldText dan newText. Path hanya nama file di sandbox tulis. Jangan mengaku sudah menyimpan. Jika writeAllowed false, jangan usulkan perubahan.'
)

server = patch(
  server,
  'Kamu hanya mengolah teks. Kamu tidak memiliki akses ke internet, file, shell, atau akun.',
  'Kamu mengolah teks dan dapat mengusulkan alat proyek ketika diizinkan. Kamu tidak memiliki akses langsung ke internet, file, shell, atau akun.'
)

server = patch(
  server,
  'Jawab berdasarkan kutipan yang relevan dan sertakan label [R1], [R2] sesuai sumber.',
  'Jika sumber tersedia, gunakan kutipan relevan dengan label yang benar. Jangan membuat label referensi jika tidak ada sumber.'
)

// ====================================
// VALIDASI PROVIDER
// ====================================

server = patch(
  server,
  'SELECT id,prompt,status,answer FROM tasks WHERE chatId=? ORDER BY created DESC,rowid DESC LIMIT 1',
  'SELECT id,prompt,status,answer,provider FROM tasks WHERE chatId=? ORDER BY created DESC,rowid DESC LIMIT 1'
)

server = patch(
  server,
  "            if(!call)\n              fail('Model belum menghasilkan rencana alat yang valid.')",
  `            if(!call&&writer.enabled&&last.provider==='local'&&JSON.parse(last.prompt).writeAllowed===true){

              const write=parseWriteCall(last.answer)

              if(write) return json(200,{
                ...state(),
                toolPreview:writer.preview(
                  data.id,
                  last.id,
                  write
                )
              })
            }

            if(!call)
              fail('Model belum menghasilkan rencana alat yang valid.')`
)

// ====================================
// ENDPOINT WRITE DAN ROLLBACK
// ====================================

server = patch(
  server,
  "          if (data.action==='rag-find') {",
  `          if(data.action==='write-apply'||data.action==='write-undo'){

            if(!writer.enabled||data.approved!==true)
              fail('Perubahan lokal memerlukan persetujuan.',403)

            if(data.action==='write-apply'){

              const last=db.prepare(
                'SELECT id,prompt,status,provider FROM tasks WHERE chatId=? ORDER BY created DESC,rowid DESC LIMIT 1'
              ).get(data.id)

              if(
                !last||
                last.id!==data.turn||
                last.status!=='review'||
                last.provider!=='local'||
                JSON.parse(last.prompt).writeAllowed!==true
              ){
                fail('Rencana tulis bukan giliran terbaru.')
              }

              writer.apply(
                data.id,
                data.turn,
                data.previewId
              )

            }else{
              writer.undo(data.previewId)
            }

            return json(200,state())
          }

          if (data.action==='rag-find') {`
)

server = patch(
  server,
  "    projectRoot: lan ? '' : (process.env.XIA_PROJECT_ROOT || ''),",
  "    projectRoot: lan ? '' : (process.env.XIA_PROJECT_ROOT || ''),\n    writeRoot: lan ? '' : (process.env.XIA_WRITE_ROOT || ''),"
)

// ====================================
// UPDATE DASHBOARD CHAT
// ====================================

chat = patch(
  chat,
  "      setDraft('Analisis hasil alat untuk menjawab pertanyaan sebelumnya.')",
  "      setDraft(result.toolPreview.result.write?'':'Analisis hasil alat untuk menjawab pertanyaan sebelumnya.')"
)

chat = patch(
  chat,
  "      !active ||\n      !draft.trim() ||",
  "      !active ||\n      preview?.result.write ||\n      !draft.trim() ||"
)

// Menggunakan struktur JSX, bukan teks mentah
chat = patchRunButton(chat)

chat = patch(
  chat,
  "<Text style={{fontWeight:'bold'}}>Tinjau hasil alat sebelum dikirim</Text>",
  "<Text style={{fontWeight:'bold'}}>{preview.result.write?'Tinjau sebelum menyimpan':'Tinjau hasil alat sebelum dikirim'}</Text>"
)

chat = patch(
  chat,
  "          <Button onPress={()=>{\n            setToolPreview(null)\n            setApproved('')\n          }}>\n            Lepas hasil alat\n          </Button>",
  `          {preview.result.write&&
            <Button
              active
              disabled={busy||waiting}
              onPress={async()=>{

                if(await request({
                  action:'write-apply',
                  id:active.id,
                  turn:preview.turn,
                  previewId:preview.id,
                  approved:true
                })) reset()

              }}
            >
              Setujui dan simpan file
            </Button>
          }

          <Button onPress={()=>{setToolPreview(null);setApproved('')}}>Lepas hasil alat</Button>`
)

// ====================================
// TOMBOL ROLLBACK
// ====================================

chat = patch(
  chat,
  '        {!!data.memory&&<Button active={withMemory}',
  `        {data.writer?.enabled&&
          <Text style={{fontSize:12}}>
            Tulis lokal: xia-write-sandbox (Qwen3 saja)
          </Text>
        }

        {data.writer?.last&&
          <Button
            disabled={busy||waiting||!!preview}
            onPress={async()=>{

              if(await request({
                action:'write-undo',
                previewId:data.writer.last.id,
                approved:true
              })) reset()

            }}
          >
            Batalkan perubahan terakhir: {data.writer.last.path}
          </Button>
        }

        {!!data.memory&&<Button active={withMemory}`
)

chat = patch(
  chat,
  '                !route?.ready ||\n                !draft.trim() ||',
  '                !route?.ready ||\n                !!preview?.result.write ||\n                !draft.trim() ||'
)

// ====================================
// VALIDASI JSX SEBELUM MENULIS
// ====================================

jsx(chat)

// ====================================
// BACKUP FILE
// ====================================

const backup = path.join(
  os.homedir(),
  '.nala-local',
  'v5-upgrade-' + Date.now()
)

fs.mkdirSync(backup, { recursive: true })

const files = {
  'server.mjs': server,
  'XiaChat.js': chat
}

for (const file of Object.keys(files)) {
  fs.copyFileSync(
    file,
    path.join(backup, file)
  )
}

// ====================================
// VALIDASI SERVER
// ====================================

const tmp = path.join(backup, 'check.mjs')

fs.writeFileSync(tmp, server)

execFileSync(
  process.execPath,
  ['--check', tmp],
  { stdio: 'inherit' }
)

// ====================================
// REPLACE FILE
// ====================================

try {
  for (const [file, s] of Object.entries(files)) {
    fs.writeFileSync(file, s)
  }

} catch (e) {

  for (const file of Object.keys(files)) {
    fs.copyFileSync(
      path.join(backup, file),
      file
    )
  }

  throw e
}

console.log('')
console.log('====================================')
console.log(' XIA AI V5 BERHASIL DIPASANG')
console.log('====================================')
console.log('Backup:', backup)
console.log('')
console.log('Selanjutnya jalankan npm test')