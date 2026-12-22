
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync } = require('node:child_process')

const read = f =>
  fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n')

const files = {}

const png = 'assets/xia-agent-logo.png'
const webp = 'assets/xia-agent-logo.webp'

const logo = fs.existsSync(png) ? png : webp

if (!fs.existsSync(logo)) {
  throw Error(
    'Simpan logo di '+png+' atau '+webp
  )
}

const img = fs.readFileSync(logo)

if (
  logo === png
    ? img.subarray(0,8).toString('hex') !== '89504e470d0a1a0a'
    : img.toString('ascii',0,4) !== 'RIFF' ||
      img.toString('ascii',8,12) !== 'WEBP'
) {
  throw Error('Format logo tidak sesuai ekstensi.')
}

// Replacement dengan pemeriksaan versi

function replace(s,a,b) {

  if (s.split(a).length !== 2) {
    throw Error(
      'Versi file berbeda, belum diubah: ' +
      a.slice(0,90)
    )
  }

  return s.replace(a,()=>b)
}

// Palet desain baru XIA Agent

const colors = {
  '#23231f':'#17253a',
  '#726f69':'#607086',
  '#e8e5de':'#dce4ef',
  '#c7441b':'#5548c8',
  '#faf9f6':'#f4f7fc',
  '#f1efeb':'#eef2f8',
  '#f4f1eb':'#edf2fa',
  '#f7f5f1':'#f0f4fa',
  '#fffefa':'#ffffff',
  '#fff0e6':'#eae7ff',
  '#6152aa':'#5548c8',
  '#f1edff':'#eeeaff',
  '#147464':'#087e91',
  '#e4f4ed':'#def6f9',
  '#af5529':'#93612b',
  '#fff0db':'#fff3dc',
  '#87847d':'#8493a6',
  '#ddd8cd':'#dce4ef',
  '#79462d':'#c1d4f1',
  '#3f271d':'#ffffff',
  '#694431':'#e2eafa',
  '#19170d66':'#101b3766',
  '#348864':'#16836e',
  '#cf8c30':'#c98322',
  '#ad332a':'#ad332a',
  '#b13b27':'#ad332a'
}

const palette = s =>
  s.replace(
    /#[0-9a-f]{8}\b|#[0-9a-f]{6}\b/gi,
    c => colors[c.toLowerCase()] || c
  )

const brand = s =>
  s.replace(/XIA AI/g,'XIA Agent')

// =================================
// APP.JS
// =================================

let app = palette(brand(read('App.js')))

if (!app.includes(
  "import XiaOrchestrator from './XiaOrchestrator'"
)) {
  throw Error('V8C belum terpasang.')
}

if (app.includes('XIA_AGENT_UI_V1')) {
  throw Error('Redesign sudah terpasang.')
}

// Logo baru

app = replace(
  app,

  `function Logo() {
  return (
    <View style={row}>
      <Mark />
      <T b s={26} style={{ letterSpacing: -1.4 }}>
        XIA Agent
      </T>
    </View>
  )
}`,

  `function Logo({ inverse = false, compact = false }) {
  return (
    <View style={[row, { flexShrink: 0, gap: 9 }]}>
      <Mark size={compact ? 32 : 42} />
      <T
        b
        c={inverse ? '#ffffff' : ink}
        s={compact ? 19 : 22}
        style={{ letterSpacing: -0.6 }}
      >
        XIA Agent
      </T>
    </View>
  )
}`
)

// Header halaman login

app = replace(
  app,
  '<Logo />\n            </View>\n          </View>\n          <View style={{ padding: 24, gap: 15 }}>',
  '<Logo inverse />\n            </View>\n          </View>\n          <View style={{ padding: 24, gap: 15 }}>'
)

// Navigation styling

app = replace(
  app,
  'c = page === i ? orange : sub',
  "c = desktop ? (page === i ? '#ffffff' : '#aebfda') : (page === i ? orange : sub)"
)

app = replace(
  app,
  "backgroundColor: i === page ? '#eae7ff' : undefined,",
  "backgroundColor: i === page ? '#293656' : 'transparent',"
)

app = replace(
  app,
  "{ flex: 1, flexDirection: 'column', paddingHorizontal: 0, gap: 3 }",
  "{ flexGrow: 1, minWidth: 66, flexDirection: 'column', paddingHorizontal: 8, paddingVertical: 10, gap: 4, backgroundColor: i === page ? '#eae7ff' : 'transparent' }"
)

app = replace(
  app,
  "<T c={orange} b style={{ marginLeft: 'auto' }}>",
  '<T c="#55d6ec" b style={{ marginLeft: \'auto\' }}>'
)

// Status model

app = replace(
  app,
  "<T c={sub} s={12} b>\n        {count + ' dari 4 dikonfigurasi'}",
  "<T c={desktop ? '#c5d4ec' : sub} s={12} b>\n        {count + '/4 model siap'}"
)

// Sidebar desktop

app = replace(
  app,

  `            width: 225,
            borderRightWidth: 1,
            borderColor: line,
            backgroundColor: '#ffffff',
            padding: 18,
            paddingTop: 30,
            gap: 5,`,

  `            width: 244,
            borderRightWidth: 1,
            borderColor: '#22304c',
            backgroundColor: '#14203a',
            padding: 16,
            paddingTop: 24,
            gap: 5,`
)

app = replace(
  app,

  `          <View style={{ paddingLeft: 10, marginBottom: 40 }}>
            <Logo />
          </View>
          {[6, 5, 0, 1, 2, 3].map(nav)}
          <View style={{ marginTop: 'auto', padding: 12, gap: 5 }}>
            {status}
            <T s={12} c={sub}>
              {money(budget.used)} / {money(budget.limit)} · Estimasi API
            </T>
          </View>
          {nav(4)}`,

  `          <View style={{ paddingLeft: 6, marginBottom: 22 }}>
            <Logo inverse />
          </View>

          <T c="#8498bd" b s={11}
            style={{paddingHorizontal:12}}>
            WORKSPACE
          </T>

          {[0, 6, 5].map(nav)}

          <T c="#8498bd" b s={11}
            style={{paddingHorizontal:12,marginTop:14}}>
            TUGAS
          </T>

          {[1, 2, 3].map(nav)}

          <View style={{
            marginTop: 'auto',
            padding: 13,
            gap: 9,
            backgroundColor:'#202e4a',
            borderRadius:14
          }}>

            {status}

            <T s={12} c="#c5d4ec">
              Estimasi API bulanan
            </T>

            <T b s={16} c="#ffffff">
              {money(budget.used)}
            </T>

            <View style={{
              height:6,
              borderRadius:6,
              backgroundColor:'#384766',
              overflow:'hidden'
            }}>
              <View style={{
                height:6,
                width:(
                  budget.limit
                    ? Math.min(100,Math.max(0,budget.used/budget.limit*100))
                    : 0
                )+'%',
                backgroundColor:'#16c6d9'
              }}/>
            </View>

            <T s={11} c="#c5d4ec">
              Batas {money(budget.limit)}
            </T>

          </View>

          {nav(4)}`
)

// Header mobile

app = replace(
  app,

  '<Logo />\n          <Btn on={() => go(4)}>{status}</Btn>',

  '<Logo compact />\n          <Btn label="Pengaturan model" on={() => go(4)}>{status}</Btn>'
)

// Bottom navigation scrollable

app = replace(
  app,

  `          {[6, 5, 0, 1, 2, 3, 4].map(nav)}`,

  `          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              flexGrow:1,
              gap:3,
              paddingHorizontal:6
            }}
          >
            {[0, 6, 5, 1, 2, 3, 4].map(nav)}
          </ScrollView>`
)

// Statistik dan shortcut dashboard

app = replace(
  app,

  `            <View
              style={[
                box,
                {
                  padding: small ? 12 : 18,
                  gap: 12,
                  boxShadow: '0px 4px 12px rgba(60,40,12,0.04)',
                },
              ]}
            >`,

  `            <View style={{
              flexDirection:'row',
              flexWrap:'wrap',
              gap:10
            }}>

              {[
                ['Antrean', tasks.filter(t=>t.status==='queued').length, '#5548c8'],
                ['Dikerjakan', tasks.filter(t=>t.status==='running').length, '#087e91'],
                ['Perlu ditinjau', review.length, '#93612b']
              ].map(([label,n,c])=>(

                <View key={label} style={[
                  box,
                  {
                    flex:1,
                    minWidth:small?96:140,
                    padding:small?12:16,
                    gap:4
                  }
                ]}>
                  <T s={12} c={sub}>{label}</T>
                  <T s={28} b c={c}>{n}</T>
                </View>

              ))}
            </View>

            <View style={{
              flexDirection:'row',
              flexWrap:'wrap',
              gap:8
            }}>

              <Btn
                style={{
                  backgroundColor:'#eae7ff',
                  flexGrow:1,
                  paddingVertical:12
                }}
                on={()=>go(6)}
              >
                <ListOrdered color={orange} size={18}/>
                <T c={orange} b>Susun rencana Agent</T>
              </Btn>

              <Btn
                style={{
                  backgroundColor:'#def6f9',
                  flexGrow:1,
                  paddingVertical:12
                }}
                on={()=>go(5)}
              >
                <MessageCircle color="#087e91" size={18}/>
                <T c="#087e91" b>Chat dengan AI</T>
              </Btn>

            </View>

            <View style={[
              box,
              {
                padding:small?12:20,
                gap:12,
                boxShadow:'0px 4px 16px rgba(27,43,78,0.05)'
              }
            ]}>
              <T b s={18}>Buat tugas baru</T>`
)

app = replace(
  app,
  'paddingTop: desktop ? 36 : 8,',
  'paddingTop: desktop ? 24 : 10,'
)

files['App.js'] =
  '// XIA_AGENT_UI_V1\n'+app

// =================================
// ART.JS - LOGO DAN HERO
// =================================

files['Art.js'] = `import React from 'react'

import {
  View,
  Image
} from 'react-native'

const logo = require('./${logo}')

export function Mark({size=42}) {

  return (
    <Image
      source={logo}
      resizeMode="contain"
      style={{
        width:size,
        height:size
      }}
      accessibilityLabel="Logo XIA Agent"
    />
  )
}

export function Dawn({compact}) {

  return (

    <View
      pointerEvents="none"
      style={{
        flex:1,
        overflow:'hidden',
        backgroundColor:'#17243f'
      }}
    >

      <View style={{
        position:'absolute',
        right:compact?-92:-48,
        top:-110,
        width:330,
        height:330,
        borderRadius:165,
        backgroundColor:'#42388b',
        opacity:0.65
      }}/>

      <View style={{
        position:'absolute',
        right:compact?-110:18,
        top:compact?-88:-70,
        width:220,
        height:220,
        borderRadius:110,
        borderWidth:1,
        borderColor:'#8479ea',
        opacity:0.6
      }}/>

      <View style={{
        position:'absolute',
        right:compact?-130:55,
        bottom:-120,
        width:250,
        height:250,
        borderRadius:125,
        backgroundColor:'#087e91',
        opacity:0.25
      }}/>

      <View style={{
        position:'absolute',
        right:compact?-48:116,
        bottom:-60,
        width:190,
        height:190,
        borderRadius:95,
        borderWidth:1,
        borderColor:'#49c9dc',
        opacity:0.55
      }}/>

    </View>

  )
}
`

// =================================
// XIACHAT.JS
// =================================

let chat = palette(
  brand(read('XiaChat.js'))
)

chat = replace(
  chat,
  "import {RichAnswer} from './NalaV2'",
  "import {RichAnswer} from './NalaV2'\nimport {Mark} from './Art'"
)

// State untuk panel lipat

chat = replace(
  chat,

  '  const [toolMode,setToolMode]=useState(false)',

  `  const [toolMode,setToolMode]=useState(false)
  const [showTools,setShowTools]=useState(false)
  const [showSidebar,setShowSidebar]=useState(false)`
)

chat = replace(
  chat,

  '  const consentKey=JSON.stringify([',

  `  const forceTools=toolMode||!!preview||!!context||withMemory||shown.length>0

  const consentKey=JSON.stringify([`
)

// Sidebar chat responsive

chat = replace(
  chat,

  `      <View style={desktop?{width:230}:undefined}>
        {side}
      </View>`,

  `      {!desktop&&!!active&&(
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

      )}`
)

// Avatar jawaban AI

chat = replace(
  chat,

  `          <Text style={{fontWeight:'bold'}}>XIA Agent · {models[provider]}</Text>`,

  `          <View style={{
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
          </View>`
)

// Panel tool dan konteks dapat dilipat

chat = replace(
  chat,

  `        <Button
          active={toolMode}`,

  `        <Button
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
          active={toolMode}`
)

chat = replace(
  chat,

  "            {cloud&&(\n              <Button",

  "        </ScrollView>)}\n            {cloud&&(\n              <Button"
)

chat = replace(
  chat,
  "      padding:12\n    }}>",
  "      padding:16\n    }}>"
)

chat = replace(
  chat,

  "        borderRadius:16,\n        padding:14,",

  "        borderRadius:18,\n        borderWidth:1,\n        borderColor:'#dce4ef',\n        padding:16,"
)

files['XiaChat.js'] = chat

// =================================
// XIAORCHESTRATOR.JS
// =================================

let orchestrator = palette(
  brand(read('XiaOrchestrator.js'))
)

// Ringkasan dapat dilipat

orchestrator = replace(
  orchestrator,

  "  const [notice,setNotice] = useState('')",

  "  const [notice,setNotice] = useState('')\n  const [showSummary,setShowSummary] = useState(true)"
)

// Warna status kartu Agent

orchestrator = replace(
  orchestrator,

  "    <View style={panel}>\n\n      <Text",

  `    <View style={[
      panel,
      {
        borderLeftWidth:3,
        borderLeftColor:p.status==='completed'
          ? '#16836e'
          : p.status==='blocked'
            ? '#ad332a'
            : '#5548c8'
      }
    ]}>

      <Text`
)

orchestrator = replace(
  orchestrator,

  `          {!!review.answer && (

            <RichAnswer text={reviewText}/>

          )}`,

  `          {!!review.answer && (

            <>

              <Button
                title={showSummary
                  ? 'Sembunyikan ringkasan'
                  : 'Lihat ringkasan'}
                onPress={()=>setShowSummary(v=>!v)}
              />

              {showSummary&&(
                <RichAnswer text={reviewText}/>
              )}

            </>

          )}`
)

// Judul workspace

orchestrator = replace(
  orchestrator,
  '        Agent Orchestrator',
  '        Workspace Agent'
)

// Tampilan input Agent

orchestrator = replace(
  orchestrator,

  '            minHeight: 110,',

  `            minHeight:120,
            padding:12,
            borderWidth:1,
            borderColor:'#dce4ef',
            borderRadius:12,
            color:'#17253a',`
)

orchestrator = replace(
  orchestrator,

  '      {(data.plans || []).map(p => (',

  `      {!!data.plans?.length&&(
        <Text style={{
          fontSize:18,
          fontWeight:'700',
          color:'#17253a'
        }}>
          Rencana pekerjaan ({data.plans.length})
        </Text>
      )}

      {(data.plans || []).map(p => (`
)

files['XiaOrchestrator.js'] = orchestrator

// =================================
// MARKDOWN DAN MEMORY
// =================================

files['NalaV2.js'] =
  palette(brand(read('NalaV2.js')))

// =================================
// SERVER DAN BRANDING
// =================================

let server = brand(read('server.mjs'))

server = replace(
  server,
  "        '.png': 'image/png',",
  "        '.png': 'image/png',\n        '.webp': 'image/webp',"
)

files['server.mjs'] = server

files['xia-orchestrator.mjs'] =
  brand(read('xia-orchestrator.mjs'))

files['firebase-server.mjs'] =
  brand(read('firebase-server.mjs'))

files['push.android.js'] =
  brand(read('push.android.js'))
    .replace(
      'Tinjauan Nala',
      'Tinjauan XIA Agent'
    )

// Halaman login GPT

files['Nala-Plus.mjs'] =
  brand(read('Nala-Plus.mjs'))
    .replace('#101114','#14203a')
    .replace('#1c1d22','#202e4a')
    .replace(
      'background: white;\n                  color: black;',
      'background: #5548c8;\n                  color: white;'
    )

// =================================
// APP METADATA
// =================================

const config = JSON.parse(
  read('app.json')
)

config.expo.name = 'XIA Agent'

config.expo.web = {
  ...config.expo.web,
  name:'XIA Agent'
}

// Ikon aplikasi dan favicon jika logo PNG

if (logo === png) {

  config.expo.icon = './'+png

  config.expo.web.favicon = './'+png
}

files['app.json'] =
  JSON.stringify(config,null,2)+'\n'

// Nama package NPM

const pkg = JSON.parse(
  read('package.json')
)

pkg.name = 'xia-agent'

pkg.description =
  'XIA Agent - asisten pribadi multi-model'

files['package.json'] =
  JSON.stringify(pkg,null,2)+'\n'

// Sinkronisasi package-lock

const lock = JSON.parse(
  read('package-lock.json')
)

lock.name = pkg.name

if (lock.packages?.['']) {

  lock.packages[''].name = pkg.name
}

files['package-lock.json'] =
  JSON.stringify(lock,null,2)+'\n'

// Branding dokumentasi

for (const f of ['README.md','FIREBASE.md']) {

  files[f] = brand(read(f))
    .replace(/Nala 3 AI/g,'XIA Agent')
    .replace(/\bNala\b(?![-.][A-Za-z0-9])/g,'XIA Agent')
}

// =================================
// BACKUP DAN VALIDASI
// =================================

const backup = path.join(
  os.homedir(),
  '.nala-local',
  'ui-v1-'+Date.now()
)

fs.mkdirSync(backup,{
  recursive:true
})

for (const [f,s] of Object.entries(files)) {

  fs.copyFileSync(
    f,
    path.join(backup,f)
  )

  if (f.endsWith('.mjs')) {

    const check = path.join(
      backup,
      'check.mjs'
    )

    fs.writeFileSync(check,s)

    execFileSync(
      process.execPath,
      ['--check',check],
      {stdio:'inherit'}
    )
  }
}

// =================================
// TERAPKAN REDESIGN
// =================================

try {

  for (const [f,s] of Object.entries(files)) {

    fs.writeFileSync(
      f,
      s,
      'utf8'
    )
  }

} catch(e) {

  for (const f of Object.keys(files)) {

    fs.copyFileSync(
      path.join(backup,f),
      f
    )
  }

  throw e
}

console.log('====================================')
console.log('XIA Agent UI Redesign berhasil')
console.log('Logo: '+logo)
console.log('File diperbarui: '+Object.keys(files).length)
console.log('Backup: '+backup)
console.log('====================================')
