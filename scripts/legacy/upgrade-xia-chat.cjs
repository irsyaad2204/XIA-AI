
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

let server = fs.readFileSync('server.mjs','utf8').replace(/\r\n/g,'\n')
let app = fs.readFileSync('App.js','utf8').replace(/\r\n/g,'\n')

if(server.includes('xia_threads') && app.includes("'./XiaChat'") && fs.existsSync('XiaChat.js')){
  console.log('XIA AI Chat sudah terpasang.')
  process.exit(0)
}

if(!server.includes('nala_memory') || !fs.existsSync('NalaV2.js'))
  throw Error('Jalankan upgrade Nala V2 terlebih dahulu.')

function patch(s,a,b){
  if(s.split(a).length!==2)
    throw Error('Versi berbeda, file belum diubah: '+a.slice(0,100))
  return s.replace(a,()=>b)
}

// ==================================================
// CLAUDE API
// ==================================================

server=patch(server,'const cloudModels = {',`const cloudModels = {
  claude: { name: 'claude-haiku-5-5', input: 0.10, output: 0.50 },`)

server=patch(server,'    roles[job.kind]',`    (job.kind === 'chat'
      ? 'Input berupa JSON percakapan. Gunakan riwayat sebagai konteks, jawab pesan terbaru. Konteks bisa terpotong. Jangan mengarang detail yang hilang.'
      : roles[job.kind])`)

server=patch(server,'async function cloudReply(job, key, transport) {',String.raw`async function cloudReply(job, key, transport) {
  if (job.provider === 'claude') {
    const res = await transport('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      redirect: 'error',
      headers: {
        'x-api-key': key,
        'anthropic-version': '2026-10-21',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: cloudModels.claude.name,
        max_tokens: outputLimit,
        system: instruction(job),
        messages: [{ role: 'user', content: job.prompt }]
      }),
      signal: AbortSignal.timeout(120000)
    })

    if (!res.ok) throw new PublicError('Claude HTTP ' + res.status + '. Periksa API key, saldo dan kuota di Claude Console.')

    const data = await res.json()

    const answer = data.content
      ?.filter(p=>p.type==='text')
      .map(p=>p.text)
      .join('\n')
      .trim()

    if(!answer) throw new PublicError('Claude tidak memberikan jawaban teks.')

    const u = data.usage

    const cost = Number.isSafeInteger(u?.input_tokens) && u.input_tokens >= 0 &&
      Number.isSafeInteger(u?.output_tokens) && u.output_tokens >= 0
      ? charge('claude',u.input_tokens,u.output_tokens)
      : holdFor(job)

    return {
      answer: answer + (data.stop_reason==='max_tokens' ? '\n\n[Jawaban terpotong.]' : ''),
      cost
    }
  }`)

server=patch(server,'    transport: plus?.transport,',`    transport: plus ? (url, opts) =>
      url === 'https://api.anthropic.com/v1/messages' ? fetch(url, opts) : plus.transport(url, opts)
      : undefined,`)

server=patch(server,'      gemini: process.env.GEMINI_API_KEY,',`      gemini: process.env.GEMINI_API_KEY,
      claude: process.env.ANTHROPIC_API_KEY,`)

server=patch(server,"        gemini: { name: cloudModels.gemini.name, ready: configured('gemini') },",`        gemini: { name: cloudModels.gemini.name, ready: configured('gemini') },
        claude: { name: cloudModels.claude.name, ready: configured('claude'), mode: 'api' },`)

// ==================================================
// CHAT DATABASE & CONVERSATION HISTORY
// ==================================================

server=patch(server,'  const all = () =>',String.raw`  db.exec("CREATE TABLE IF NOT EXISTS xia_threads(id TEXT PRIMARY KEY,provider TEXT NOT NULL,title TEXT NOT NULL,created INTEGER NOT NULL)")

  const cols = db.prepare('PRAGMA table_info(tasks)').all().map(c=>c.name)

  if(!cols.includes('chatId')) db.exec("ALTER TABLE tasks ADD COLUMN chatId TEXT")
  if(!cols.includes('message')) db.exec("ALTER TABLE tasks ADD COLUMN message TEXT")

  function chats(){
    return db.prepare("SELECT * FROM xia_threads ORDER BY created DESC, rowid DESC").all().map(t=>({
      ...t,
      turns: db.prepare("SELECT id,message,answer,status,error FROM tasks WHERE chatId=? ORDER BY created,rowid").all(t.id)
    }))
  }

  function chatAction({action,id,provider,prompt,consent,context}){
    if(action === 'chat-new'){
      if(!['local','gemini','openai','claude'].includes(provider))
        fail('Model tidak valid.')

      if(provider!=='local' && !configured(provider))
        fail('API key belum tersedia.')

      if(db.prepare('SELECT count(*) AS n FROM xia_threads').get().n>=12)
        fail('Batas 12 chat. Hapus chat lama dahulu.')

      db.prepare('INSERT INTO xia_threads VALUES(?,?,?,?)')
        .run(randomUUID(),provider,'Chat baru',now())

      return
    }

    if(typeof id!=='string') fail('Chat tidak valid.')

    const t=db.prepare('SELECT * FROM xia_threads WHERE id=?').get(id)

    if(!t) fail('Chat tidak ditemukan.',404)

    const pending=db.prepare("SELECT * FROM tasks WHERE chatId=? AND status IN ('queued','running')").all(id)

    if(action==='chat-remove'){
      if(pending.some(x=>x.status==='running'))
        fail('Tunggu jawaban selesai.')

      db.exec('BEGIN')

      try {
        db.prepare('DELETE FROM tasks WHERE chatId=?').run(id)
        db.prepare('DELETE FROM xia_threads WHERE id=?').run(id)
        db.exec('COMMIT')
      } catch(e){
        db.exec('ROLLBACK')
        throw e
      }

      return
    }

    if(action!=='chat-send') fail('Aksi chat tidak dikenal.')

    if(provider!==t.provider)
      fail('Buat chat baru jika ingin berganti model.')

    if(pending.length)
      fail('Tunggu jawaban sebelumnya.')

    if(provider==='local' && !online)
      fail('Jalankan Ollama terlebih dahulu.')

    if(typeof prompt!=='string'||!prompt.trim()||prompt.length>3000)
      fail('Pesan maksimal 3000 karakter.')

    if(context != null && (typeof context!=='string'||context.length>2000))
      fail('Memory tidak valid.')

    if(db.prepare('SELECT count(*) AS n FROM tasks WHERE chatId=?').get(id).n>=20)
      fail('Batas 20 giliran. Buat chat baru.')

    const payload={
      riwayat:[],
      memory:context||'',
      pesan:prompt.trim()
    }

    const encode=()=>JSON.stringify(payload)

    if(Buffer.byteLength(encode())>6000)
      fail('Pesan dan memory terlalu panjang.')

    const past=db.prepare("SELECT message,answer FROM tasks WHERE chatId=? AND status='review' ORDER BY created DESC,rowid DESC LIMIT 6").all(id)

    for(const p of past){
      payload.riwayat.unshift({
        user:p.message.slice(0,1200),
        assistant:p.answer.slice(0,2000)
      })

      if(Buffer.byteLength(encode())>6000){
        payload.riwayat.shift()
        break
      }
    }

    const content=encode()

    validate(provider,'chat',consent,content)

    const time=now()

    db.exec('BEGIN')

    try{
      db.prepare("INSERT INTO tasks(id,kind,prompt,priority,created,runAt,status,provider,chatId,message) VALUES(?,?,?,?,?,?,?,?,?,?)")
        .run(
          randomUUID(),
          'chat',
          content,
          1,
          time,
          time,
          'queued',
          provider,
          id,
          prompt.trim()
        )

      if(t.title==='Chat baru'){
        db.prepare('UPDATE xia_threads SET title=? WHERE id=?')
          .run(prompt.trim().slice(0,48),id)
      }

      db.exec('COMMIT')
    }catch(e){
      db.exec('ROLLBACK')
      throw e
    }
  }

  const all = () =>`)

server=patch(
  server,
  "SELECT * FROM tasks ORDER BY created DESC, rowid DESC",
  "SELECT * FROM tasks WHERE chatId IS NULL ORDER BY created DESC, rowid DESC"
)

server=patch(
  server,
  '      tasks: all(),',
  '      tasks: all(),\n      chats: chats(),'
)

server=patch(
  server,
  '    consent,\n  }) {',
  '    consent,\n    context,\n  }) {\n    if(typeof action===\'string\' && action.startsWith(\'chat-\')) return chatAction({action,id,provider,prompt,consent,context})'
)

server=patch(
  server,
  "    if (!task) fail('Tugas tidak ditemukan', 404)",
  "    if (!task || task.chatId) fail('Tugas tidak ditemukan', 404)"
)

server=patch(
  server,
  'SELECT count(*) AS n FROM tasks\').get().n >= 250',
  'SELECT count(*) AS n FROM tasks WHERE chatId IS NULL\').get().n >= 250'
)

server=patch(
  server,
  '      db.prepare("UPDATE tasks SET status=\'review\',answer=? WHERE id=?").run(',
  `      if (task.chatId && answer.length > 20000) answer = answer.slice(0,20000) + '\\n[Jawaban dibatasi panjang penyimpanan.]'
      db.prepare("UPDATE tasks SET status='review',answer=? WHERE id=?").run(`
)

// ==================================================
// MENU CHAT DAN MODEL KEEMPAT
// ==================================================

app=patch(
  app,
  "import { MemoryEditor, RichAnswer } from './NalaV2'",
  "import { MemoryEditor, RichAnswer } from './NalaV2'\nimport ChatPanel from './XiaChat'"
)

app=patch(app,'  CalendarDays,','  CalendarDays,\n  MessageCircle,')

app=patch(
  app,
  "  ['Pengaturan', Settings2],",
  "  ['Pengaturan', Settings2],\n  ['Chat', MessageCircle],"
)

app=patch(
  app,
  "  openai: 'GPT',",
  "  openai: 'GPT',\n  claude: 'Claude',"
)

app=patch(
  app,
  "const company = { gemini: 'Google', openai: 'OpenAI' }",
  "const company = { gemini: 'Google', openai: 'OpenAI', claude: 'Anthropic' }"
)

app=patch(app,"[0, 1, 2, 3].map(nav)","[5, 0, 1, 2, 3].map(nav)")
app=patch(app,"{pages.map((_, i) => nav(i))}","{[5, 0, 1, 2, 3, 4].map(nav)}")
app=patch(app,"count + ' dari 3 dikonfigurasi'","count + ' dari 4 dikonfigurasi'")

app=patch(
  app,
  "['auto', 'local', 'gemini', 'openai']",
  "['auto', 'local', 'gemini', 'openai', 'claude']"
)

app=patch(
  app,
  ": 'GEMINI_API_KEY')",
  ": key === 'claude' ? 'ANTHROPIC_API_KEY' : 'GEMINI_API_KEY')"
)

app=patch(
  app,
  "              {' '}Estimasi GPT API:",
  "              {' '}Estimasi Claude: {money(budget.byProvider?.claude || 0)}.\n              {' '}Estimasi GPT API:"
)

app=patch(
  app,
  '      <ScrollView\n        ref={scroll}',
  `      {page === 5 ? <ChatPanel data={data} request={request} busy={busy} error={error} /> : <ScrollView
        ref={scroll}`
)

app=patch(
  app,
  '      </ScrollView>\n      {!desktop && (',
  '      </ScrollView>}\n      {!desktop && ('
)

// ==================================================
// REBRANDING: XIA AI
// ==================================================

server=server
  .replace(/\bNala\b(?!-Plus)/g,'XIA AI')
  .replace('NALA 3 AI','XIA AI · 4 MODEL')

app=app.replace(/\bNala\b/g,'XIA AI')

// ==================================================
// CHAT USER INTERFACE
// ==================================================

const ui=String.raw`import React,{useState,useRef,useEffect} from 'react'

import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  useWindowDimensions
} from 'react-native'

import {RichAnswer} from './NalaV2'
import * as Clipboard from 'expo-clipboard'

const models={
  local:'Qwen3',
  openai:'GPT',
  gemini:'Gemini',
  claude:'Claude'
}

const labels={
  queued:'Antrean',
  running:'Sedang menjawab…',
  failed:'Gagal'
}

function Button({children,onPress,active,disabled}){
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        padding:10,
        borderRadius:10,
        backgroundColor:active?'#c7441b':'#f1efeb',
        opacity:disabled?0.45:1
      }}
    >
      <Text style={{
        color:active?'white':'#23231f',
        fontWeight:'600'
      }}>
        {children}
      </Text>
    </Pressable>
  )
}

export default function ChatPanel({data,request,busy,error}){
  const {width}=useWindowDimensions()
  const desktop=width>=1000
  const chats=data.chats||[]

  const [selected,setSelected]=useState('')
  const [model,setModel]=useState('local')
  const [draft,setDraft]=useState('')
  const [withMemory,setWithMemory]=useState(false)
  const [approved,setApproved]=useState('')
  const [remove,setRemove]=useState(false)
  const [copied,setCopied]=useState('')

  const scroll=useRef(null)

  const active=chats.find(c=>c.id===selected)||chats[0]
  const turns=active?.turns||[]
  const provider=active?.provider

  const waiting=turns.some(t=>['queued','running'].includes(t.status))
  const cloud=!!provider && provider!=='local'
  const context=withMemory?(data.memory||''):''
  const route=data.routes?.[provider]
  const last=turns[turns.length-1]

  const consentKey=JSON.stringify([
    active?.id,draft,context,turns.length,last?.status
  ])

  const confirmed=approved===consentKey

  useEffect(()=>{
    scroll.current?.scrollToEnd({animated:false})
  },[active?.id,turns.length,last?.status])

  function reset(){
    setDraft('')
    setWithMemory(false)
    setApproved('')
    setRemove(false)
    setCopied('')
  }

  async function create(){
    if(await request({
      action:'chat-new',
      provider:model
    })){
      reset()
      setSelected('')
    }
  }

  async function send(){
    if(
      !active ||
      !draft.trim() ||
      waiting ||
      busy ||
      !route?.ready ||
      (cloud&&!confirmed)
    ) return

    if(await request({
      action:'chat-send',
      id:active.id,
      provider,
      consent:provider,
      prompt:draft,
      context
    })){
      reset()
    }
  }

  const side=(
    <View style={{
      gap:10,
      padding:12,
      backgroundColor:'white',
      borderRadius:16
    }}>
      <Text style={{fontSize:18,fontWeight:'bold'}}>
        Chat baru
      </Text>

      <View style={{
        flexDirection:'row',
        flexWrap:'wrap',
        gap:6
      }}>
        {Object.entries(models).map(([k,name])=>(
          <Button
            key={k}
            active={model===k}
            disabled={busy||(k!=='local'&&!data.routes?.[k]?.ready)}
            onPress={()=>setModel(k)}
          >
            {name}
          </Button>
        ))}
      </View>

      <Text style={{fontSize:12,color:'#726f69'}}>
        {data.routes?.[model]?.name||model}
        {model==='claude'?' · API berbayar':''}
      </Text>

      {!data.routes?.claude?.ready&&(
        <Text style={{fontSize:11,color:'#726f69'}}>
          Claude memerlukan ANTHROPIC_API_KEY dan kredit API.
        </Text>
      )}

      <Button active disabled={busy} onPress={create}>
        + Buat chat
      </Button>

      <Text style={{fontWeight:'bold'}}>
        Riwayat chat ({chats.length}/12)
      </Text>

      <ScrollView
        horizontal={!desktop}
        style={{maxHeight:desktop?360:78}}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{
          flexDirection:desktop?'column':'row',
          gap:6,
          paddingBottom:6
        }}>
          {chats.map(c=>(
            <Button
              key={c.id}
              active={active?.id===c.id}
              disabled={busy}
              onPress={()=>{
                setSelected(c.id)
                reset()
              }}
            >
              {models[c.provider]} · {c.title.slice(0,24)}
            </Button>
          ))}
        </View>
      </ScrollView>
    </View>
  )

  return (
    <View style={{
      flex:1,
      minHeight:0,
      flexDirection:desktop?'row':'column',
      gap:10,
      padding:12
    }}>
      <View style={desktop?{width:230}:undefined}>
        {side}
      </View>

      <View style={{
        flex:1,
        minHeight:0,
        minWidth:0,
        backgroundColor:'white',
        borderRadius:16,
        padding:14,
        gap:10
      }}>
        <View style={{
          flexDirection:'row',
          flexWrap:'wrap',
          justifyContent:'space-between',
          alignItems:'center',
          gap:8
        }}>
          <View style={{flex:1}}>
            <Text style={{fontSize:20,fontWeight:'bold'}}>
              XIA AI
            </Text>

            <Text style={{color:'#726f69'}}>
              {active
                ? (route?.name||models[provider])+' · '+turns.length+'/20 giliran'
                : 'Pilih model dan buat chat.'}
            </Text>
          </View>

          {!!active&&(
            <Button
              disabled={busy||turns.some(x=>x.status==='running')}
              onPress={()=>setRemove(!remove)}
            >
              Hapus
            </Button>
          )}
        </View>

        {remove&&(
          <View style={{gap:6}}>
            <Text>Hapus chat ini beserta riwayatnya?</Text>

            <Button active disabled={busy} onPress={async()=>{
              if(await request({
                action:'chat-remove',
                id:active.id
              })){
                reset()
                setSelected('')
              }
            }}>
              Ya, hapus chat
            </Button>

            <Button onPress={()=>setRemove(false)}>
              Batal
            </Button>
          </View>
        )}

        {!!error&&(
          <Text style={{color:'#b13b27'}}>{error}</Text>
        )}

        <ScrollView
          ref={scroll}
          style={{flex:1}}
          contentContainerStyle={{gap:14,paddingBottom:12}}
          keyboardShouldPersistTaps="handled"
        >
          {!turns.length&&(
            <Text style={{color:'#726f69',paddingTop:16}}>
              Mulai percakapan dengan pertanyaanmu.
              Riwayat tersimpan di laptop.
            </Text>
          )}

          {turns.map(t=>(
            <View key={t.id} style={{gap:10}}>
              <Text selectable style={{
                alignSelf:'flex-end',
                backgroundColor:'#f1edff',
                padding:12,
                borderRadius:14,
                maxWidth:'86%',
                lineHeight:22
              }}>
                {t.message}
              </Text>

              <Text style={{fontWeight:'bold'}}>
                XIA AI · {models[provider]}
              </Text>

              {t.answer?(
                <>
                  <RichAnswer text={t.answer}/>

                  <Button onPress={async()=>{
                    try{
                      await Clipboard.setStringAsync(t.answer)
                      setCopied(t.id)
                    }catch{}
                  }}>
                    {copied===t.id?'Tersalin':'Salin jawaban'}
                  </Button>
                </>
              ):(
                <Text style={{
                  color:t.status==='failed'?'#b13b27':'#726f69'
                }}>
                  {t.error||labels[t.status]||'Menunggu'}
                </Text>
              )}
            </View>
          ))}
        </ScrollView>

        {!!active&&(
          <View style={{
            gap:7,
            borderTopWidth:1,
            borderColor:'#e8e5de',
            paddingTop:8
          }}>
            <TextInput
              multiline
              value={draft}
              onChangeText={v=>{
                setDraft(v)
                setApproved('')
              }}
              maxLength={3000}
              placeholder="Tanya apa saja…"
              style={{
                minHeight:55,
                maxHeight:135,
                padding:10,
                borderWidth:1,
                borderColor:'#e8e5de',
                borderRadius:12,
                textAlignVertical:'top'
              }}
            />

            {!!data.memory&&(
              <Button active={withMemory} onPress={()=>{
                setWithMemory(!withMemory)
                setApproved('')
              }}>
                {withMemory?'Memory aktif':'Gunakan memory'}
              </Button>
            )}

            {!!context&&(
              <ScrollView style={{maxHeight:100}}>
                <Text selectable style={{
                  fontSize:12,
                  color:'#726f69'
                }}>
                  Memory yang ikut dikirim: {context}
                </Text>
              </ScrollView>
            )}

            {cloud&&(
              <Button
                active={confirmed}
                onPress={()=>setApproved(confirmed?'':consentKey)}
              >
                {confirmed
                  ? 'Disetujui'
                  : 'Setujui pengiriman pesan dan riwayat terbaru ke '+models[provider]}
              </Button>
            )}

            <Button
              active
              disabled={
                busy ||
                waiting ||
                !route?.ready ||
                !draft.trim() ||
                (cloud&&!confirmed)
              }
              onPress={send}
            >
              {waiting?'Menunggu jawaban…':'Kirim'}
            </Button>

            <Text style={{fontSize:11,color:'#726f69'}}>
              Konteks memakai sampai 6 giliran terbaru dalam batas 6000 byte.
              {cloud
                ? 'Pesan dan konteks chat dikirim ke provider ini. '+(
                    provider==='openai'&&route?.mode==='plan'
                      ? 'Kuota ChatGPT.'
                      : 'Pemakaian API dapat berbayar.'
                  )
                : 'Model berjalan lokal.'}
            </Text>
          </View>
        )}
      </View>
    </View>
  )
}
`

// ==================================================
// SIMPAN PERUBAHAN DAN BACKUP
// ==================================================

const config=JSON.parse(
  fs.readFileSync('app.json','utf8')
)

config.expo.name='XIA AI'

if(config.expo.web)
  config.expo.web.name='XIA AI'

const firebase=fs.readFileSync('firebase-server.mjs','utf8')
  .replace(/\bNala\b/g,'XIA AI')

const memoryUI=fs.readFileSync('NalaV2.js','utf8')
  .replace(/\bNala\b/g,'XIA AI')

const loginFile='Nala-Plus.mjs'

const plusSource=fs.existsSync(loginFile)
  ? fs.readFileSync(loginFile,'utf8')
  : null

const renameLogin=plusSource?.includes('export async function login(folder)')
  && plusSource.length<50000

const backup=path.join(
  os.homedir(),
  '.nala-local',
  'xia-chat-backup-'+Date.now()
)

if(fs.existsSync('XiaChat.js'))
  throw Error('XiaChat.js sudah ada. Tidak ditimpa.')

fs.mkdirSync(backup,{recursive:true})

for(const f of [
  'server.mjs',
  'App.js',
  'app.json',
  'firebase-server.mjs',
  'NalaV2.js',
  ...(renameLogin?[loginFile]:[])
]){
  fs.copyFileSync(
    f,
    path.join(backup,f),
    fs.constants.COPYFILE_EXCL
  )
}

fs.writeFileSync('XiaChat.js',ui,{flag:'wx'})
fs.writeFileSync('server.mjs',server)
fs.writeFileSync('App.js',app)
fs.writeFileSync('app.json',JSON.stringify(config,null,2)+'\n')
fs.writeFileSync('firebase-server.mjs',firebase)
fs.writeFileSync('NalaV2.js',memoryUI)

if(renameLogin)
  fs.writeFileSync(
    loginFile,
    plusSource
      .replace(/\bNala AI\b/g,'XIA AI')
      .replace(/\bNala\b(?!-Plus)/g,'XIA AI')
  )

console.log('XIA AI Chat terpasang. Cadangan:',backup)
