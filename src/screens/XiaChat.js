import React,{useState,useRef,useEffect} from 'react'

import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  useWindowDimensions
} from 'react-native'

import {RichAnswer} from '../components/NalaV2'
import {Mark} from '../components/Art'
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
        backgroundColor:active?'#5548c8':'#eef2f8',
        opacity:disabled?0.45:1
      }}
    >
      <Text style={{
        color:active?'white':'#17253a',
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
  const [toolMode,setToolMode]=useState(false)
  const [showTools,setShowTools]=useState(false)
  const [showSidebar,setShowSidebar]=useState(false)
  const [toolPreview,setToolPreview]=useState(null)
  const [hits,setHits]=useState([])
  const [searched,setSearched]=useState('')
  const [showDocs,setShowDocs]=useState(false)
  const [deleteDoc,setDeleteDoc]=useState('')
  const docs=data.knowledge||[]
  const shown=searched===draft.trim()?hits:[]
  async function findRefs(){
    const q=draft.trim()
    const result=await request({action:'rag-find',prompt:q})
    if(result){
      setHits(result.ragResults||[])
      setSearched(q)
      setApproved('')
    }
  }

  const scroll=useRef(null)

  const active=chats.find(c=>c.id===selected)||chats[0]
  const turns=active?.turns||[]
  const provider=active?.provider

  const waiting=turns.some(t=>['queued','running'].includes(t.status))
  const cloud=!!provider && provider!=='local'
  const context=withMemory?(data.memory||''):''
  const route=data.routes?.[provider]
  const last=turns[turns.length-1]

  const preview=toolPreview&&toolPreview.thread===active?.id&&toolPreview.turn===last?.id?toolPreview:null

  const forceTools=toolMode||!!preview||!!context||withMemory||shown.length>0

  const consentKey=JSON.stringify([
    active?.id,draft,context,turns.length,
    last?.status,shown.map(x=>x.id),
    toolMode,preview?.id
  ])

  async function runTool(){
    if(!active||!last?.toolCall||busy||waiting) return

    const result=await request({
      action:'tool-preview',
      id:active.id,
      turn:last.id,
      approved:true
    })

    if(result?.toolPreview){
      setToolPreview({
        ...result.toolPreview,
        thread:active.id
      })

      setDraft(result.toolPreview.result.write?'':'Analisis hasil alat untuk menjawab pertanyaan sebelumnya.')
      setToolMode(false)
      setHits([])
      setSearched('')
      setWithMemory(false)
      setApproved('')
    }
  }

  const confirmed=approved===consentKey

  useEffect(()=>{
    scroll.current?.scrollToEnd({animated:false})
  },[active?.id,turns.length,last?.status])

  function reset(){
    setDraft('');setWithMemory(false);setApproved('');setRemove(false);setCopied('');setHits([]);setSearched('');setToolMode(false);setToolPreview(null)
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
      preview?.result.write ||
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
      consent:provider,prompt:draft,context,references:shown.map(x=>x.id),toolMode,...(preview?{toolResultId:preview.id}:{})})){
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

      <Text style={{fontSize:12,color:'#607086'}}>
        {data.routes?.[model]?.name||model}
        {model==='claude'?' · API berbayar':''}
      </Text>

      {!data.routes?.claude?.ready&&(
        <Text style={{fontSize:11,color:'#607086'}}>
          Claude memerlukan ANTHROPIC_API_KEY dan kredit API.
        </Text>
      )}

      <Button active disabled={busy} onPress={create}>
        + Buat chat
      </Button>

    <Button onPress={()=>setShowDocs(!showDocs)}>Knowledge Base ({docs.length})</Button>
    {showDocs&&<View style={{gap:6}}>
      <Text style={{fontSize:11,color:'#607086'}}>Impor dari terminal: npm run knowledge -- import "lokasi-file"</Text>
      <ScrollView style={{maxHeight:160}}>
        {docs.map(d=><View key={d.id} style={{gap:4,paddingVertical:6}}>
          <Text>{d.name} · {d.chunks} potongan</Text>
          <Button disabled={busy} onPress={async()=>{
            if(deleteDoc!==d.id){setDeleteDoc(d.id);return}
            if(await request({action:'rag-remove',id:d.id})){setDeleteDoc('');setHits([]);setApproved('')}
          }}>{deleteDoc===d.id?'Konfirmasi hapus':'Hapus sumber'}</Button>
        </View>)}
      </ScrollView>
      <Text style={{fontSize:11,color:'#607086'}}>Menghapus sumber tidak menghapus kutipan dalam chat lama.</Text>
    </View>}
    {data.workers&&
      <View style={{
        backgroundColor:'#edf2fa',
        borderRadius:10,
        padding:10,
        gap:4
      }}>

        <Text style={{fontWeight:'bold'}}>
          Worker {data.workers.active}/{data.workers.limit}
        </Text>

        <Text style={{
          fontSize:12,
          color:'#607086'
        }}>
          {data.workers.providers.length
            ? data.workers.providers
                .map(p=>models[p]||p)
                .join(' · ')
            : 'Tidak ada model yang sedang mengerjakan tugas'
          }
        </Text>

      </View>
    }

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
      padding:16
    }}>
      {!desktop&&!!active&&(
        <Button onPress={()=>setShowSidebar(v=>!v)}>
          {showSidebar
            ? 'Sembunyikan daftar chat'
            : 'Daftar chat dan model'}
        </Button>
      )}

      {(desktop||showSidebar||!active)&&(

        <ScrollView
          style={desktop
            ? {width:246,flexGrow:0}
            : {maxHeight:270,flexGrow:0}}
          keyboardShouldPersistTaps="handled"
        >
          {side}
        </ScrollView>

      )}

      <View style={{
        flex:1,
        minHeight:0,
        minWidth:0,
        backgroundColor:'white',
        borderRadius:18,
        borderWidth:1,
        borderColor:'#dce4ef',
        padding:16,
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
              XIA Agent
            </Text>

            <Text style={{color:'#607086'}}>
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
          <Text style={{color:'#ad332a'}}>{error}</Text>
        )}

        <ScrollView
          ref={scroll}
          style={{flex:1}}
          contentContainerStyle={{gap:14,paddingBottom:12}}
          keyboardShouldPersistTaps="handled"
        >
          {!turns.length&&(
            <Text style={{color:'#607086',paddingTop:16}}>
              Mulai percakapan dengan pertanyaanmu.
              Riwayat tersimpan di laptop.
            </Text>
          )}

          {turns.map(t=>(
            <View key={t.id} style={{gap:10}}>
              <Text selectable style={{
                alignSelf:'flex-end',
                backgroundColor:'#eeeaff',
                padding:12,
                borderRadius:14,
                maxWidth:'86%',
                lineHeight:22
              }}>
                {t.message}
              </Text>

          {!!t.sources?.length&&<View style={{gap:3,padding:8,backgroundColor:'#edf2fa',borderRadius:8}}>
            <Text style={{fontWeight:'bold'}}>Kutipan sumber</Text>
            {t.sources.map(r=><Text selectable key={r.ref} style={{fontSize:12,lineHeight:18}}>
              [{r.ref}] {r.name}{r.page?' · hal. '+r.page:''} · bagian {r.part}{'\n'}{r.text}
            </Text>)}
          </View>}
          {t.toolResult&&<View style={{backgroundColor:'#edf2fa',padding:8,borderRadius:8}}>
            <Text style={{fontWeight:'bold'}}>
              Hasil alat: {t.toolResult.call.tool} · {t.toolResult.call.path}
            </Text>
            <Text selectable style={{fontSize:12,lineHeight:18}}>
              {t.toolResult.text}
            </Text>
          </View>}

          {t.toolCall&&<View style={{borderWidth:1,borderColor:'#dce4ef',padding:10,borderRadius:10,gap:6}}>
            <Text style={{fontWeight:'bold'}}>
              Rencana alat
            </Text>
            <Text selectable>
              {t.toolCall.tool} · {t.toolCall.path}
              {t.toolCall.start?' · baris '+t.toolCall.start+'–'+(t.toolCall.start+t.toolCall.lines-1):''}
            </Text>

            {t.id===last?.id&&data.projectTools&&
              <Button active disabled={busy||waiting} onPress={runTool}>{['create_file','replace_text'].includes(t.toolCall.tool)?'Tinjau perubahan':t.toolCall.tool==='check_js'?'Jalankan cek sintaks':'Setujui baca lokal'}</Button>}
          </View>}

          <View style={{
            flexDirection:'row',
            alignItems:'center',
            gap:8,
            marginTop:4
          }}>
            <Mark size={26}/>
            <Text style={{
              fontWeight:'700',
              color:'#17253a'
            }}>
              XIA Agent · {models[provider]}
            </Text>
          </View>

              {t.answer?(
                <>
                  <RichAnswer text={t.answer}/>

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

  {data.office?.enabled &&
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

  {data.office?.enabled &&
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
  )}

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
                  color:t.status==='failed'?'#ad332a':'#607086'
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
            borderColor:'#dce4ef',
            paddingTop:8
          }}>
            <TextInput
              multiline
              value={draft}
              onChangeText={v=>{setDraft(v);setApproved('');setHits([]);setSearched('')}}
              maxLength={3000}
              placeholder="Tanya apa saja…"
              style={{
                minHeight:55,
                maxHeight:135,
                padding:10,
                borderWidth:1,
                borderColor:'#dce4ef',
                borderRadius:12,
                textAlignVertical:'top'
              }}
            />

        <Button
          disabled={forceTools}
          onPress={()=>setShowTools(v=>!v)}
        >
          {forceTools
            ? 'Alat & konteks aktif'
            : showTools
              ? 'Sembunyikan alat & konteks'
              : 'Alat & konteks'}
        </Button>

        {(showTools||forceTools)&&(

          <ScrollView
            style={{
              maxHeight:desktop?240:150,
              flexGrow:0
            }}
            contentContainerStyle={{
              gap:7,
              paddingBottom:5
            }}
            keyboardShouldPersistTaps="handled"
          >

        <Button
          active={toolMode}
          disabled={busy||waiting||!!preview||!data.projectTools}
          onPress={()=>{
            setToolMode(!toolMode)
            setHits([])
            setSearched('')
            setApproved('')
          }}>
          {toolMode?'Mode alat proyek aktif':'Mode alat proyek'}
        </Button>

        {!data.projectTools&&
          <Text style={{fontSize:11,color:'#607086'}}>
            Atur XIA_PROJECT_ROOT di .env dan gunakan server lokal tanpa --lan.
          </Text>}

        {toolMode&&<Text style={{fontSize:12}}>
          Model boleh mengusulkan daftar atau pembacaan file.
          Aksi menunggu persetujuan.
        </Text>}

        {preview&&<View style={{gap:5,backgroundColor:'#edf2fa',padding:9,borderRadius:10}}>
          <Text style={{fontWeight:'bold'}}>{preview.result.write?'Tinjau sebelum menyimpan':'Tinjau hasil alat sebelum dikirim'}</Text>

          <Text>{preview.result.call.path}</Text>

          <ScrollView style={{maxHeight:160}}>
            <Text selectable style={{fontSize:12,lineHeight:18}}>
              {preview.result.text}
            </Text>
          </ScrollView>

          <Text style={{fontSize:11,color:'#607086'}}>
            Isi file dapat memuat informasi rahasia.
            Kirim hanya setelah diperiksa.
          </Text>

          {preview.result.write&&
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

          <Button onPress={()=>{setToolPreview(null);setApproved('')}}>Lepas hasil alat</Button>
        </View>}

        <Button disabled={busy||waiting||toolMode||!!preview||!draft.trim()||!docs.length} onPress={findRefs}>
          {busy?'Memproses…':'Cari referensi lokal'}
        </Button>
        {!!searched&&searched===draft.trim()&&!shown.length&&<Text style={{fontSize:12}}>Tidak ada kutipan terpilih.</Text>}
        {!!shown.length&&<View style={{gap:4}}>
          <Text style={{fontWeight:'bold'}}>Tinjau kutipan sebelum kirim ({shown.length})</Text>
          <ScrollView style={{maxHeight:170}}>
            {shown.map((r,i)=><View key={r.id} style={{gap:4,padding:7,backgroundColor:'#edf2fa'}}>
              <Text selectable style={{fontSize:12,fontWeight:'bold'}}>
                [R{i+1}] {r.name}{r.page?' · hal. '+r.page:''} · bagian {r.part}
              </Text>
              <Text selectable style={{fontSize:12}}>{r.text}</Text>
              <Button onPress={()=>{setHits(old=>old.filter(x=>x.id!==r.id));setApproved('')}}>Lepas kutipan</Button>
            </View>)}
          </ScrollView>
        </View>}
        {data.writer?.enabled&&
          <Text style={{fontSize:12}}>
            Tulis dan cek sintaks: xia-write-sandbox (Qwen3 saja)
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

        {!!data.memory&&<Button active={withMemory} onPress={()=>{
          setWithMemory(!withMemory);setApproved('')
        }}>
          {withMemory?'Memory aktif':'Gunakan memory'}
        </Button>}

            {!!context&&(
              <ScrollView style={{maxHeight:100}}>
                <Text selectable style={{
                  fontSize:12,
                  color:'#607086'
                }}>
                  Memory yang ikut dikirim: {context}
                </Text>
              </ScrollView>
            )}

        </ScrollView>)}
            {cloud&&(
              <Button
                active={confirmed}
                onPress={()=>setApproved(confirmed?'':consentKey)}
              >
                {confirmed
                  ? 'Disetujui'
                  : 'Setujui pengiriman pesan, riwayat, kutipan dan hasil alat ke '+models[provider]}
              </Button>
            )}

            <Button
              active
              disabled={
                busy ||
                waiting ||
                !route?.ready ||
                !!preview?.result.write ||
                !draft.trim() ||
                (cloud&&!confirmed)
              }
              onPress={send}
            >
              {waiting?'Menunggu jawaban…':'Kirim'}
            </Button>

            <Text style={{fontSize:11,color:'#607086'}}>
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
