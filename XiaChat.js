import React,{useState,useRef,useEffect} from 'react'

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
