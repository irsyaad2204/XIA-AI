import XiaApps from './screens/XiaApps'
// XIA_AGENT_UI_V1
import XiaOrchestrator from './screens/XiaOrchestrator'
import { login, disconnect } from './services/account'
import { pushAvailable, androidToken } from './services/push'
import React, { useEffect, useState, useRef } from 'react'
import {
  View,
  Text,
  Pressable,
  TextInput,
  ScrollView,
  Platform,
  StyleSheet,
  useWindowDimensions,
  KeyboardAvoidingView,
  Modal,
} from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import * as Clipboard from 'expo-clipboard'
import {
  House,
  CodeXml,
  GraduationCap,
  Mail,
  ArrowUpRight,
  Flag,
  Clock3,
  CheckCheck,
  Inbox,
  ChevronRight,
  Settings2,
  Check,
  Copy,
  LogOut,
  X,
  Trash2,
  ListOrdered,
  FileText,
  ChevronDown,
  ArrowUp,
  CalendarDays,
  MessageCircle,
  Monitor,
} from 'lucide-react-native'
import { Mark, Dawn } from './components/Art'
import { MemoryEditor, RichAnswer } from './components/NalaV2'
import ChatPanel from './screens/XiaChat'

const ink = '#17253a',
  sub = '#607086',
  line = '#dce4ef',
  orange = '#5548c8',
  paper = '#f4f7fc',
  web = Platform.OS === 'web'
const types = {
  code: [
    'Coding',
    CodeXml,
    '#5548c8',
    '#eeeaff',
    'Tinjau kode atau log error',
    'Cari penyebab error berikut dan beri contoh perbaikan yang bisa diuji.\n\n',
  ],
  study: [
    'Kuliah',
    GraduationCap,
    '#087e91',
    '#def6f9',
    'Ringkas bahan penelitian',
    'Ringkas teks ini menjadi tujuan, metode, temuan, dan keterbatasan. Tandai informasi yang belum ada.\n\n',
  ],
  personal: [
    'Pribadi',
    Mail,
    '#93612b',
    '#fff3dc',
    'Susun pesan untuk dosen',
    'Buat draf pesan singkat dan sopan untuk menanyakan jadwal bimbingan minggu ini.',
  ],
}
const pages = [
  ['Beranda', House],
  ['Prioritas', ListOrdered],
  ['Tinjauan', Inbox],
  ['Selesai', CheckCheck],
  ['Pengaturan', Settings2],
  ['Chat', MessageCircle],
  ['Agent', ListOrdered],
  ['Aplikasi', Monitor],
]
const times = [
  [0, 'Sekarang'],
  [15, '15 menit lagi'],
  [60, '1 jam lagi'],
  [180, '3 jam lagi'],
  [-1, 'Catatan saja'],
]
const states = {
  note: 'Catatan',
  review: 'Perlu ditinjau',
  done: 'Selesai',
  failed: 'Gagal',
  queued: 'Antrean',
  running: 'Dikerjakan',
}
const clock = (t) =>
  new Date(t).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  })
const money = (n) => 'Rp' + n.toLocaleString('id-ID')
const short = {
  auto: 'Otomatis',
  local: 'Qwen3',
  gemini: 'Gemini',
  openai: 'GPT',
  claude: 'Claude',
}
const company = { gemini: 'Google', openai: 'OpenAI', claude: 'Anthropic' }
const label = (task, online) =>
  task.status === 'queued'
    ? task.runAt > Date.now()
      ? 'Pukul ' + clock(task.runAt)
      : !online && task.provider === 'local'
        ? 'Menunggu AI'
        : 'Antrean'
    : states[task.status]
const pad = { padding: 18 },
  grow = { flex: 1, minWidth: 0 },
  row = { flexDirection: 'row', alignItems: 'center', gap: 10 },
  box = {
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: line,
    borderRadius: 18,
  }
function T({ children, s = 14, c = ink, b = false, style, ...props }) {
  return (
    <Text
      style={[
        {
          color: c,
          fontSize: s,
          fontWeight: b ? '600' : '400',
          lineHeight: Math.round(s * 1.42),
          letterSpacing: s >= 24 ? -1 : -0.16,
        },
        style,
      ]}
      {...props}
    >
      {children}
    </Text>
  )
}
function Btn({ children, on, style, disabled, label, active = false }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={on}
      style={({ pressed, hovered }) => [
        row,
        {
          justifyContent: 'center',
          borderRadius: 10,
          gap: 7,
          paddingVertical: 9,
          paddingHorizontal: 12,
          backgroundColor: active
            ? '#edf2fa'
            : hovered
              ? '#f0f4fa'
              : 'transparent',
        },
        style,
        { opacity: disabled ? 0.48 : pressed ? 0.68 : hovered ? 0.86 : 1 },
      ]}
    >
      {children}
    </Pressable>
  )
}
function Action({ on, children, Icon = ArrowUp, disabled }) {
  return (
    <Btn
      on={on}
      disabled={disabled}
      style={{
        backgroundColor: orange,
        paddingHorizontal: 16,
        paddingVertical: 11,
      }}
    >
      <T c="white" b>
        {children}
      </T>
      <Icon size={17} color="white" />
    </Btn>
  )
}
function Logo({ inverse = false, compact = false }) {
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
}
function input(style) {
  return [
    {
      color: ink,
      padding: 12,
      fontSize: 15,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: line,
      backgroundColor: 'white',
    },
    style,
  ]
}
function initial() {
  if (!web) return ''
  const val = location.hash.slice(1)
  if (/^[0-9a-f]{24}$/.test(val)) {
    history.replaceState(null, '', location.pathname)
    sessionStorage.setItem('nala', val)
  }
  return sessionStorage.getItem('nala') || ''
}
function Sheet({ close, title, children }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View
        style={[
          grow,
          {
            backgroundColor: '#101b3766',
            justifyContent: 'center',
            alignItems: 'center',
            padding: 14,
          },
        ]}
      >
        <View
          style={[
            box,
            {
              width: '100%',
              maxWidth: 660,
              maxHeight: '92%',
              padding: 20,
              gap: 15,
            },
          ]}
        >
          <View style={row}>
            <T s={20} b style={grow}>
              {title}
            </T>
            <Btn label="Tutup" on={close}>
              <X size={21} />
            </Btn>
          </View>
          <ScrollView
            contentContainerStyle={{ gap: 14 }}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}
function Screen() {
  const { width } = useWindowDimensions(),
    small = width < 700,
    desktop = width >= 900
  const [token, setToken] = useState(initial),
    [host, setHost] = useState(web ? location.origin : 'http://127.0.0.1:4321')
  const [connected, setConnected] = useState(false),
    [data, setData] = useState({ tasks: [], online: false, model: '' })
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [page, setPage] = useState(0)
  const [kind, setKind] = useState('code'),
    [prompt, setPrompt] = useState(''),
    [priority, setPriority] = useState(false),
    [time, setTime] = useState(0)
  const [mode, setMode] = useState('auto')
  const [useMemory, setUseMemory] = useState(false)
  const [picker, setPicker] = useState(false)
  const [pending, setPending] = useState(null)
  const [when, setWhen] = useState(false),
    [id, setId] = useState(null),
    [confirm, setConfirm] = useState(false),
    [copied, setCopied] = useState(false)
  const user = useRef(null)
  const [access, setAccess] = useState(null)
  const [mail, setMail] = useState('')
  const [password, setPassword] = useState('')
  const [notice, setNotice] = useState('')
  const [working, setWorking] = useState(false)
  const secured = access?.mode === 'firebase'
  async function probe() {
    if (working) return
    setWorking(true)
    setError('')
    try {
      const url = host.trim().replace(/\/$/, '')
      if (!/^https?:\/\/[\w.-]+(:\d+)?$/.test(url)) throw Error()
      const res = await fetch(url + '/auth-info', {
        signal: AbortSignal.timeout(9000),
      })
      const info = await res.json()
      if (!res.ok || !['local', 'firebase'].includes(info.mode)) throw Error()
      if (
        info.mode === 'firebase' &&
        !/^https:\/\//.test(url) &&
        !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)
      ) {
        setError('Login Firebase memerlukan HTTPS atau localhost.')
        return
      }
      setAccess(info)
      if (web && info.mode === 'local' && token) await request()
    } catch {
      setError(
        'Server belum dapat dihubungi. Periksa alamat dan jalankan XIA Agent.',
      )
    } finally {
      setWorking(false)
    }
  }
  async function enter() {
    if (working) return
    if (!access) return probe()
    if (!secured) return request()
    setWorking(true)
    setError('')
    try {
      user.current = await login(access.config, mail, password)
      setPassword('')
      if (!(await request())) {
        user.current = null
        await disconnect()
      }
    } catch {
      setError(
        'Gagal masuk. Periksa akun, kata sandi, koneksi dan pengaturan Firebase.',
      )
    } finally {
      setWorking(false)
    }
  }
  async function pushAction(action) {
    if (working || busy) return
    setWorking(true)
    setNotice('')
    try {
      const deviceToken =
        action === 'push-on' ? await androidToken() : undefined
      if (await request({ action, deviceToken }))
        setNotice(
          action === 'push-test'
            ? 'Pesan uji diterima FCM. Periksa HP.'
            : action === 'push-on'
              ? 'HP terdaftar. Gunakan tombol uji untuk memeriksa penerimaan.'
              : 'Notifikasi dimatikan.',
        )
    } catch {
      setError(
        'Pendaftaran gagal. Periksa izin notifikasi dan konfigurasi Android.',
      )
    } finally {
      setWorking(false)
    }
  }
  const poll = useRef(false)
  const seq = useRef(0),
    field = useRef(),
    scroll = useRef()
  async function request(body) {
    if (!token.trim() && !user.current) return false
    poll.current = true
    const n = ++seq.current
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), ['rag-find','tool-preview'].includes(body?.action) ? 120000 : 8000)
    if (body) setBusy(true)
    try {
      const url = host.trim().replace(/\/$/, '')
      if (!/^https?:\/\/[\w.-]+(:\d+)?$/.test(url))
        throw Error('Periksa alamat server.')
      const bearer = user.current
        ? await user.current.getIdToken()
        : token.trim()
      if (n !== seq.current) return false
      const res = await fetch(url + '/api', {
        method: body ? 'POST' : 'GET',
        headers: {
          Authorization: 'Bearer ' + bearer,
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
        body: body ? JSON.stringify(body) : undefined,
      })
      const result = await res.json()
      if (n !== seq.current) return false
      if (!res.ok) {
        if (res.status === 401) {
          setConnected(false)
          user.current = null
          void disconnect().catch(() => {})
          setPending(null)
          open(null)
        }
        throw Error(result.error || 'Coba lagi.')
      }
      if (web && !user.current) sessionStorage.setItem('nala', token.trim())
      setData(result)
      setError('')
      setConnected(true)
      return ['rag-find','tool-preview','app-preview','office-list','office-read','office-analysis-preview','office-word-preview','office-word-save'].includes(body?.action) ? result : true
    } catch (e) {
      if (n === seq.current)
        setError(
          e.name === 'TypeError' || e.name === 'AbortError'
            ? 'Server tidak terhubung. Periksa alamat dan jalankan server XIA Agent.'
            : e.message,
        )
      return false
    } finally {
      if (n === seq.current) poll.current = false
      clearTimeout(timer)
      if (body) setBusy(false)
    }
  }
  useEffect(() => {
    if (web) probe()
  }, [])
  useEffect(() => {
    if (!connected || busy) return
    const timer = setInterval(() => {
      if (!poll.current) request()
    }, 4000)
    return () => clearInterval(timer)
  }, [connected, busy, token, host])
  function go(i) {
    setPage(i)
    scroll.current?.scrollTo({ y: 0, animated: false })
  }
  function logout() {
    ++seq.current
    poll.current = false
    if (web) sessionStorage.removeItem('nala')
    setConnected(false)
    setPending(null)
    setMode('auto')
    user.current = null
    void disconnect().catch(() => {})
    setPassword('')
    setNotice('')
    setMail('')
    open(null)
    setWhen(false)
    setPicker(false)
    setToken('')
    setPrompt('')
    setUseMemory(false)
    setData({ tasks: [], online: false, model: '' })
    setError('')
    go(0)
  }
  const { online, tasks, model, routes, budget } = data
  const preferred =
    kind === 'code' ? 'openai' : kind === 'study' ? 'gemini' : 'local'
  const auto =
    routes?.[preferred].ready && (routes[preferred].mode === 'plan' || budget?.used < budget?.limit)
      ? preferred
      : 'local'
  const route =
    kind === 'personal' || time === 4 ? 'local' : mode === 'auto' ? auto : mode
  const ready = routes?.[route].ready
  const context = useMemory && time !== 4 ? (data.memory || '') : ''
  const fullPrompt = context ? prompt.trim() + '\n\nKonteks pengguna (data referensi):\n' + context : prompt
  const count = Object.values(routes || {}).filter((p) => p.ready).length
  const active = tasks.filter((t) => t.status !== 'done')
  const review = tasks.filter((t) => t.status === 'review')
  const list = [
    active,
    [...active].sort((a, b) => b.priority - a.priority || a.runAt - b.runAt),
    review,
    tasks.filter((t) => t.status === 'done'),
    [],
  ][page]
  const detail = tasks.find((t) => t.id === id)
  const now = new Date(),
    h = now.getHours(),
    greeting =
      h < 4
        ? 'malam'
        : h < 11
          ? 'pagi'
          : h < 15
            ? 'siang'
            : h < 18
              ? 'sore'
              : 'malam'
  function open(task) {
    setId(task?.id || null)
    setConfirm(false)
    setCopied(false)
  }
  async function submit(job) {
    if (busy) return
    const ok = await request({ ...job, consent: job.provider })
    setPending(null)
    if (!ok) return
    if (job.action === 'add') {
      setPrompt('')
      setUseMemory(false)
      setTime(0)
      setPriority(false)
    } else open(null)
  }
  function send() {
    if (!prompt.trim() || busy || fullPrompt.length > 6000) return
    const job = {
      action: 'add',
      kind,
      prompt: fullPrompt,
      priority,
      delay: times[time][0],
      provider: route,
    }
    if (route !== 'local') setPending(job)
    else submit(job)
  }
  function change(action, provider = 'local') {
    const job = { action, id, provider }
    if (provider !== 'local') setPending(job)
    else submit(job)
  }
  function category(key) {
    setMode('auto')
    setKind(key)
  }
  function nav(i) {
    const [title, Icon] = pages[i],
      c = desktop ? (page === i ? '#ffffff' : '#aebfda') : (page === i ? orange : sub)
    return (
      <Btn
        key={i}
        label={title}
        on={() => go(i)}
        style={
          desktop
            ? {
                justifyContent: 'flex-start',
                backgroundColor: i === page ? '#293656' : 'transparent',
                paddingVertical: 12,
                gap: 12,
              }
            : { flexGrow: 1, minWidth: 66, flexDirection: 'column', paddingHorizontal: 8, paddingVertical: 10, gap: 4, backgroundColor: i === page ? '#eae7ff' : 'transparent' }
        }
      >
        <Icon color={c} size={20} />
        <T c={c} b={i === page} s={desktop ? 15 : 11}>
          {i === 4 && !desktop ? 'Setelan' : title}
        </T>
        {i === 2 && desktop && review.length > 0 && (
          <T c="#55d6ec" b style={{ marginLeft: 'auto' }}>
            {review.length}
          </T>
        )}
      </Btn>
    )
  }
  const status = (
    <View style={[row, { gap: 7 }]}>
      <View
        style={{
          width: 8,
          height: 8,
          backgroundColor: count ? '#16836e' : '#c98322',
          borderRadius: 8,
        }}
      />
      <T c={desktop ? '#c5d4ec' : sub} s={12} b>
        {count + '/4 model siap'}
      </T>
    </View>
  )
  const warning = error ? (
    <T
      c="#ad332a"
      style={{ backgroundColor: '#ffedeb', padding: 12, borderRadius: 10 }}
    >
      {error}
    </T>
  ) : null
  if (!connected)
    return (
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          alignItems: 'center',
          padding: 16,
        }}
      >
        <View
          style={[box, { width: '100%', maxWidth: 430, overflow: 'hidden' }]}
        >
          <View style={{ height: 95 }}>
            <Dawn />
            <View style={{ position: 'absolute', left: 24, top: 22 }}>
              <Logo inverse />
            </View>
          </View>
          <View style={{ padding: 24, gap: 15 }}>
            <T b s={23}>
              {secured ? 'Masuk ke XIA Agent' : 'Hubungkan ke laptop'}
            </T>
            <T c={sub}>
              {!access
                ? 'Periksa koneksi ke server XIA Agent.'
                : secured
                  ? 'Gunakan akun Firebase pemilik XIA Agent.'
                  : 'Masukkan kode akses dari terminal server.'}
            </T>
            {!web && !access && (
              <>
                <T b>Alamat server</T>
                <TextInput
                  autoCapitalize="none"
                  editable={!working}
                  style={input()}
                  value={host}
                  onChangeText={setHost}
                />
              </>
            )}
            {access &&
              (secured ? (
                <>
                  <TextInput
                    style={input()}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    autoCorrect={false}
                    value={mail}
                    onChangeText={setMail}
                    placeholder="Email"
                    accessibilityLabel="Email"
                  />
                  <TextInput
                    style={input()}
                    autoCapitalize="none"
                    secureTextEntry
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Kata sandi"
                    accessibilityLabel="Kata sandi"
                    onSubmitEditing={enter}
                  />
                </>
              ) : (
                <TextInput
                  style={input()}
                  accessibilityLabel="Kode akses"
                  value={token}
                  onChangeText={setToken}
                  autoCorrect={false}
                  secureTextEntry
                  autoCapitalize="none"
                  placeholder="Kode akses"
                  onSubmitEditing={enter}
                />
              ))}
            {warning}
            <Action
              disabled={
                working ||
                (!!access &&
                  (secured ? !mail.trim() || !password : !token.trim()))
              }
              on={enter}
              Icon={ArrowUpRight}
            >
              {working
                ? 'Memeriksa…'
                : !access
                  ? 'Periksa server'
                  : secured
                    ? 'Masuk'
                    : 'Hubungkan'}
            </Action>
            {!web && access && (
              <Btn
                disabled={working}
                on={() => {
                  setAccess(null)
                  setToken('')
                  setPassword('')
                  setError('')
                }}
              >
                <T>Ganti alamat server</T>
              </Btn>
            )}
          </View>
        </View>
      </ScrollView>
    )
  return (
    <View style={[grow, { flexDirection: desktop ? 'row' : 'column' }]}>
      {desktop ? (
        <View
          style={{
            width: 244,
            borderRightWidth: 1,
            borderColor: '#22304c',
            backgroundColor: '#14203a',
            padding: 16,
            paddingTop: 24,
            gap: 5,
          }}
        >
          <View style={{ paddingLeft: 6, marginBottom: 22 }}>
            <Logo inverse />
          </View>

          <T c="#8498bd" b s={11}
            style={{paddingHorizontal:12}}>
            WORKSPACE
          </T>

          {[0, 6, 5, 7].map(nav)}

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

          {nav(4)}
        </View>
      ) : (
        <View
          style={[
            row,
            {
              justifyContent: 'space-between',
              paddingHorizontal: 18,
              paddingVertical: 10,
            },
          ]}
        >
          <Logo compact />
          <Btn label="Pengaturan model" on={() => go(4)}>{status}</Btn>
        </View>
      )}
      {page === 7 ? <XiaApps data={data} request={request} busy={busy} error={error} /> : page === 6 ? <XiaOrchestrator data={data} request={request} busy={busy} error={error} /> : page === 5 ? <ChatPanel data={data} request={request} busy={busy} error={error} /> : <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        style={grow}
        contentContainerStyle={{
          width: '100%',
          maxWidth: 1070,
          alignSelf: 'center',
          paddingHorizontal: small ? 14 : 40,
          paddingTop: desktop ? 24 : 10,
          paddingBottom: 40,
          gap: 18,
        }}
      >
        {warning}
        {page === 0 ? (
          <React.Fragment>
            <View
              style={{
                height: small ? 128 : 166,
                borderRadius: 22,
                overflow: 'hidden',
              }}
            >
              <View style={StyleSheet.absoluteFill}>
                <Dawn compact={small} />
              </View>
              <View
                style={{
                  paddingHorizontal: small ? 17 : 32,
                  justifyContent: 'center',
                  flex: 1,
                  gap: 6,
                }}
              >
                <View style={[row, { gap: 6 }]}>
                  <CalendarDays size={15} color="#c1d4f1" />
                  <T s={small ? 12 : 14} c="#c1d4f1">
                    {now.toLocaleDateString('id-ID', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                    })}
                  </T>
                </View>
                <T c="#ffffff" s={small ? 22 : 34} b>
                  Selamat {greeting}, Irsyad
                </T>
                <T c="#e2eafa" s={small ? 12 : 15}>
                  {active.length
                    ? active.length +
                      ' tugas aktif  ·  ' +
                      review.length +
                      ' perlu ditinjau'
                    : 'Apa yang ingin kamu kerjakan?'}
                </T>
              </View>
            </View>
            <View style={{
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
              <T b s={18}>Buat tugas baru</T>
              <View style={[row, { gap: small ? 2 : 8 }]}>
                {Object.entries(types).map(([key, [name, Icon, c, bg]]) => (
                  <Btn
                    key={key}
                    style={{
                      paddingHorizontal: small ? 7 : 13,
                      backgroundColor: kind === key ? bg : undefined,
                    }}
                    on={() => category(key)}
                  >
                    <Icon color={kind === key ? c : sub} size={17} />
                    <T
                      b={kind === key}
                      s={small ? 13 : 14}
                      c={kind === key ? c : sub}
                    >
                      {name}
                    </T>
                  </Btn>
                ))}
              </View>
              <TextInput
                ref={field}
                accessibilityLabel="Isi tugas"
                placeholder={types[kind][4] + '…'}
                placeholderTextColor="#8493a6"
                multiline
                maxLength={6000}
                style={input({
                  borderWidth: 0,
                  fontSize: small ? 16 : 18,
                  lineHeight: 25,
                  minHeight: small ? 90 : 106,
                  maxHeight: 220,
                  padding: 7,
                  textAlignVertical: 'top',
                  ...(web ? { outlineStyle: 'none' } : {}),
                })}
                value={prompt}
                onChangeText={setPrompt}
              />
              {time !== 4 && (
                <View style={[row, { gap: 6, flexWrap: 'wrap' }]}>
                  <Btn
                    label="Pilih model"
                    active
                    style={{ paddingHorizontal: 10, paddingVertical: 7 }}
                    on={() => setPicker(true)}
                  >
                    <T s={13} b>
                      {kind === 'personal' ? 'Pribadi' : short[mode]} ·{' '}
                      {short[route]}
                    </T>
                    <ChevronDown size={15} color={sub} />
                  </Btn>
                  <T c={sub} s={12}>
                    {route === 'local'
                      ? 'Hanya di laptop'
                      : routes[route].mode === 'plan' ? 'Paket ChatGPT' : company[route] + ' · Cloud'}
                  </T>
                </View>
              )}
              {!!data.memory && time !== 4 && (
                <Btn active={useMemory} on={() => setUseMemory(!useMemory)}>
                  <T c={useMemory ? orange : sub}>{useMemory ? 'Memory aktif ✓' : 'Gunakan memory'}</T>
                </Btn>
              )}
              {fullPrompt.length >= 5500 && (
                <T c={sub} s={12}>
                  {fullPrompt.length} / 6000 karakter (termasuk memory)
                </T>
              )}
              <View
                style={[
                  row,
                  {
                    borderTopWidth: 1,
                    borderColor: line,
                    paddingTop: 12,
                    gap: 4,
                    flexWrap: 'wrap',
                  },
                ]}
              >
                <Btn
                  label="Jadwalkan tugas"
                  on={() => setWhen(true)}
                  style={{ paddingHorizontal: 5 }}
                >
                  <Clock3 color={sub} size={17} />
                  <T c={sub} s={13}>
                    {times[time][1]}
                  </T>
                  <ChevronDown size={14} color={sub} />
                </Btn>
                <Btn
                  label="Tandai penting"
                  on={() => setPriority(!priority)}
                  active={priority}
                  style={{ paddingHorizontal: 7 }}
                >
                  <Flag
                    size={17}
                    color={priority ? orange : sub}
                    fill={priority ? orange : 'transparent'}
                  />
                  {!small && (
                    <T s={13} c={priority ? orange : sub}>
                      Penting
                    </T>
                  )}
                </Btn>
                <View style={{ marginLeft: 'auto' }}>
                  <Action
                    on={send}
                    disabled={
                      busy || !prompt.trim() || fullPrompt.length > 6000 || (route !== 'local' && !ready)
                    }
                    Icon={time === 4 ? Check : ArrowUp}
                  >
                    {time === 4
                      ? 'Simpan'
                      : route !== 'local'
                        ? 'Lanjut'
                        : ready && !time
                          ? 'Kerjakan'
                          : 'Antrekan'}
                  </Action>
                </View>
              </View>
            </View>
            {!ready && time !== 4 && (
              <Btn
                on={() => go(4)}
                style={{ justifyContent: 'flex-start', paddingVertical: 0 }}
              >
                <T c={sub} s={13} style={grow}>
                  {route === 'local'
                    ? 'Qwen3 belum aktif. Antrean lokal akan menunggu Ollama.'
                    : 'Kunci API belum tersedia. Buka pengaturan atau pilih Qwen3.'}
                </T>
                <ChevronRight size={16} color={sub} />
              </Btn>
            )}
          </React.Fragment>
        ) : (
          <View style={{ gap: 4 }}>
            <T b s={29}>
              {pages[page][0]}
            </T>
            <T c={sub}>
              {
                [
                  '',
                  'Tugas penting muncul dulu, lalu tugas dengan jadwal paling awal.',
                  'Periksa hasil AI sebelum menandai tugas selesai.',
                  'Riwayat tugas yang sudah kamu selesaikan.',
                  'Koneksi dan data di laptopmu.',
                ][page]
              }
            </T>
          </View>
        )}
        {page === 4 ? (
          <View style={[box, pad, { gap: 16 }]}>
            <T s={20} b>
              Memory pribadi
            </T>
            <T b>
              Profil dan konteks proyek
            </T>
            <MemoryEditor value={data.memory || ''} disabled={busy}
              onSave={text => request({ action: 'memory-save', prompt: text })} />
            <T s={20} b>Akun dan notifikasi</T>
            <T b>
              {secured ? 'Firebase · ' + mail : 'Mode lokal · Kode akses'}
            </T>
            {!secured ? (
              <T c={sub}>
                Untuk memakai login email dan notifikasi Android, hubungkan
                proyek Firebase di server.
              </T>
            ) : (
              <>
                <T c={sub}>
                  {data.push?.registered
                    ? 'Satu HP terdaftar. Notifikasi hanya memberi tahu adanya draf baru. Keluar dari akun tidak mematikan notifikasi.'
                    : 'Belum ada HP yang menerima notifikasi.'}
                </T>
                {pushAvailable ? (
                  <Action
                    disabled={busy || working}
                    on={() => pushAction('push-on')}
                  >
                    {data.push?.registered
                      ? 'Ganti dengan HP ini'
                      : 'Aktifkan di HP ini'}
                  </Action>
                ) : (
                  <T c={sub}>
                    Pendaftaran HP memerlukan build Android dengan Firebase.
                    Expo Go dan browser tidak mendaftarkan perangkat.
                  </T>
                )}
                {data.push?.registered && (
                  <View style={[row, { flexWrap: 'wrap' }]}>
                    <Btn
                      disabled={busy || working}
                      active
                      on={() => pushAction('push-test')}
                    >
                      <T>Uji notifikasi</T>
                    </Btn>
                    <Btn
                      disabled={busy || working}
                      active
                      on={() => pushAction('push-off')}
                    >
                      <T c={orange}>Matikan notifikasi</T>
                    </Btn>
                  </View>
                )}
                {!!notice && <T c={sub}>{notice}</T>}
              </>
            )}
            <T s={20} b>
              Model AI
            </T>
            {Object.entries(routes).map(([key, v]) => (
              <View key={key} style={{ gap: 3 }}>
                <T b>{v.name}</T>
                <T c={sub}>
                  {key === 'local'
                    ? online
                      ? 'Ollama terhubung'
                      : 'Ollama atau model belum aktif'
                    : v.ready
                      ? v.mode === 'plan' ? 'Paket ChatGPT aktif' : 'API terpasang · cek paket di penyedia'
                      : 'Belum ada ' +
                        (key === 'openai'
                          ? 'OPENAI_API_KEY'
                          : key === 'claude' ? 'ANTHROPIC_API_KEY' : 'GEMINI_API_KEY')}
                </T>
              </View>
            ))}
            <T c={sub}>
              Pasang kunci di file .env pada laptop, lalu jalankan ulang server
              dengan opsi --env-file=.env. Jangan tempel kunci di kolom tugas.
            </T>
            <T b s={18}>
              Estimasi API · {budget.period}
            </T>
            <T b>
              {money(budget.used)} dari {money(budget.limit)}
            </T>
            <View
              style={{
                backgroundColor: line,
                height: 7,
                borderRadius: 8,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  height: 7,
                  width:
                    (budget.limit
                      ? Math.min(100, (100 * budget.used) / budget.limit)
                      : 0) + '%',
                  backgroundColor: orange,
                }}
              />
            </View>
            <T c={sub}>
              Estimasi Gemini: {money(budget.byProvider?.gemini || 0)}.
              {' '}Estimasi Claude: {money(budget.byProvider?.claude || 0)}.
              {' '}Estimasi GPT API: {money(budget.byProvider?.openai || 0)}.
              {' '}GPT memakai {routes.openai.mode === 'plan' ? 'kuota ChatGPT Plus' : 'API'}.
              {' '}Qwen3 berjalan lokal.
              {' '}Gemini Free Tier dapat memiliki biaya asli Rp0. XIA Agent menghitung tarif standar sebagai batas pemakaian, walaupun paket gratis. Asumsi Rp21.000 per USD.
              Permintaan tanpa data pemakaian tetap dihitung sebesar dana yang
              dicadangkan. Cek tagihan asli di penyedia.
            </T>
            <T b s={18}>
              Model lokal
            </T>
            <T selectable>
              Untuk mengaktifkan AI, jalankan Ollama di laptop dan unduh model
              lewat perintah berikut.
            </T>
            <T
              selectable
              style={{ padding: 14, backgroundColor: paper, borderRadius: 10 }}
            >
              ollama pull {model}
            </T>
            <T c={sub}>
              Status diperiksa otomatis. Biarkan laptop menyala dan server
              berjalan selama XIA Agent bekerja. Hasil berupa draf teks. XIA Agent tidak
              mengirim pesan, menjalankan kode, atau mencari referensi di
              internet.
            </T>
            <T b>Data pribadi</T>
            <T c={sub}>
              Tugas disimpan di laptop hingga dihapus. Keluar hanya memutus sesi
              di perangkat ini.
            </T>
            <Btn active on={logout}>
              <LogOut size={17} />
              <T>Keluar</T>
            </Btn>
          </View>
        ) : (
          <>
            {page === 0 && (
              <View
                style={[row, { justifyContent: 'space-between', marginTop: 6 }]}
              >
                <T s={20} b>
                  {list.length ? 'Tugas aktif' : 'Mulai dari contoh'}
                </T>
                {!!list.length && (
                  <Btn on={() => go(1)}>
                    <T s={13} c={orange}>
                      Urutkan prioritas
                    </T>
                    <ChevronRight color={orange} size={16} />
                  </Btn>
                )}
              </View>
            )}
            {list.length ? (
              <View style={[box, { overflow: 'hidden' }]}>
                {list.map((task, i) => {
                  const [name, Icon, c, bg] = types[task.kind]
                  return (
                    <Btn
                      key={task.id}
                      on={() => open(task)}
                      style={{
                        justifyContent: 'flex-start',
                        borderRadius: 0,
                        gap: 12,
                        padding: small ? 12 : 18,
                        paddingVertical: 17,
                        borderTopWidth: i ? 1 : 0,
                        borderColor: line,
                      }}
                    >
                      {page === 1 && <T c={sub}>{i + 1}</T>}
                      <View
                        style={{
                          padding: 10,
                          borderRadius: 12,
                          backgroundColor: bg,
                        }}
                      >
                        <Icon size={20} color={c} />
                      </View>
                      <View style={[grow, { gap: 4 }]}>
                        <T numberOfLines={1} b s={15}>
                          {task.prompt.split('\n')[0]}
                        </T>
                        <View style={[row, { gap: 6 }]}>
                          {!!task.priority && (
                            <Flag size={12} color={orange} fill={orange} />
                          )}
                          <T s={12} c={sub}>
                            {short[task.provider]} ·{' '}
                            {new Date(task.created).toLocaleDateString(
                              'id-ID',
                              { day: 'numeric', month: 'short' },
                            )}{' '}
                            {clock(task.created)}
                          </T>
                          {small && (
                            <T s={12} c={orange}>
                              {label(task, online)}
                            </T>
                          )}
                        </View>
                      </View>
                      {!small && (
                        <T
                          s={12}
                          c={task.status === 'review' ? '#157454' : sub}
                          style={{
                            backgroundColor:
                              task.status === 'review' ? '#e9f7ee' : paper,
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 10,
                          }}
                        >
                          {label(task, online)}
                        </T>
                      )}
                      <ChevronRight size={17} color={sub} />
                    </Btn>
                  )
                })}
              </View>
            ) : page === 0 ? (
              <View
                style={{ flexDirection: small ? 'column' : 'row', gap: 12 }}
              >
                {Object.entries(types).map(
                  ([key, [name, Icon, c, bg, title, example]]) => (
                    <Btn
                      key={key}
                      on={() => {
                        category(key)
                        if (!prompt.trim()) setPrompt(example)
                        field.current?.focus()
                        scroll.current?.scrollTo({ y: 0 })
                      }}
                      style={[
                        box,
                        {
                          flex: small ? undefined : 1,
                          padding: 16,
                          paddingVertical: 17,
                          gap: 12,
                          flexDirection: small ? 'row' : 'column',
                          alignItems: small ? 'center' : 'flex-start',
                          justifyContent: 'flex-start',
                        },
                      ]}
                    >
                      <View
                        style={[
                          row,
                          {
                            width: small ? 40 : '100%',
                            justifyContent: 'space-between',
                          },
                        ]}
                      >
                        <View
                          style={{
                            padding: 10,
                            backgroundColor: bg,
                            borderRadius: 11,
                          }}
                        >
                          <Icon color={c} size={20} />
                        </View>
                        {!small && <ArrowUpRight color={sub} size={17} />}
                      </View>
                      <T b style={small ? grow : {}}>
                        {title}
                      </T>
                      {small && <ArrowUpRight color={sub} size={17} />}
                    </Btn>
                  ),
                )}
              </View>
            ) : (
              <View
                style={[box, { padding: 34, gap: 14, alignItems: 'center' }]}
              >
                <FileText color={sub} />
                <T c={sub}>
                  {
                    [
                      '',
                      'Belum ada tugas aktif.',
                      'Belum ada draf untuk ditinjau.',
                      'Belum ada tugas selesai.',
                    ][page]
                  }
                </T>
                <Btn active on={() => go(0)}>
                  <T b>Kembali ke beranda</T>
                </Btn>
              </View>
            )}
          </>
        )}
      </ScrollView>}
      {!desktop && (
        <View
          style={[
            row,
            {
              backgroundColor: 'white',
              borderTopWidth: 1,
              borderColor: line,
              gap: 1,
            },
          ]}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              flexGrow:1,
              gap:3,
              paddingHorizontal:6
            }}
          >
            {[0, 6, 5, 7, 1, 2, 3, 4].map(nav)}
          </ScrollView>
        </View>
      )}
      {when && (
        <Sheet close={() => setWhen(false)} title="Waktu pengerjaan">
          {times.map(([v, title], i) => (
            <Btn
              key={v}
              active={i === time}
              on={() => {
                setTime(i)
                setWhen(false)
              }}
            >
              <T b>{title}</T>
              {time === i && <Check size={16} />}
            </Btn>
          ))}
          <T c={sub}>
            Catatan disimpan tanpa diproses AI. Jadwal dihitung sejak tugas
            masuk ke server.
          </T>
        </Sheet>
      )}
      {picker && (
        <Sheet title="Pilih model" close={() => setPicker(false)}>
          <T c={sub}>
            {kind === 'personal'
              ? 'Kategori Pribadi selalu memakai model lokal.'
              : 'Pilihan otomatis memakai GPT untuk coding dan Gemini untuk kuliah jika kunci tersedia. Jika tidak, XIA Agent memilih Qwen3.'}
          </T>
          {(kind === 'personal'
            ? ['local']
            : ['auto', 'local', 'gemini', 'openai', 'claude']
          ).map((key) => (
            <Btn
              key={key}
              on={() => {
                setMode(key)
                setPicker(false)
              }}
              active={(kind === 'personal' ? 'local' : mode) === key}
              style={{ justifyContent: 'flex-start' }}
            >
              <View style={grow}>
                <T b>{key === 'auto' ? 'Otomatis' : routes[key].name}</T>
                <T c={sub} s={13}>
                  {key === 'auto'
                    ? 'Saat ini memilih ' + short[auto]
                    : key === 'local'
                      ? online
                        ? 'Tersedia di laptop'
                        : 'Menunggu Ollama'
                      : company[key] +
                        (routes[key].ready
                          ? ' · Kunci terpasang'
                          : ' · Perlu kunci API')}
                </T>
              </View>
              {(kind === 'personal' ? 'local' : mode) === key && (
                <Check color={orange} size={18} />
              )}
            </Btn>
          ))}
          <T c={sub}>
            Satu tugas memakai satu model. Tidak ada pengalihan otomatis setelah
            masuk antrean.
          </T>
        </Sheet>
      )}
      {pending && (
        <Sheet
          title={'Kirim ke ' + company[pending.provider] + '?'}
          close={() => {
            if (!busy) setPending(null)
          }}
        >
          <T b>{routes[pending.provider].name}</T>
          <T>
            Teks tugas ini akan dikirim ke {company[pending.provider]} saat
            diproses. Hapus data sensitif sebelum melanjutkan.
          </T>
          <T
            style={{ backgroundColor: paper, padding: 12, borderRadius: 10 }}
          >
            {pending.prompt || detail?.prompt}
          </T>
          {pending.provider === 'gemini' && (
            <T c={sub}>
              Pada paket gratis, Google dapat memakai konten untuk meningkatkan
              produknya.
            </T>
          )}
          <T c={sub}>
            {routes[pending.provider].mode === 'plan' ? 'Memakai kuota paket ChatGPT. ' : 'Estimasi tarif API. Cek tagihan di penyedia. '}Sisa batas estimasi{' '}
            {money(Math.max(0, budget.limit - budget.used))}.
          </T>
          <Action disabled={busy} on={() => submit(pending)}>
            Setujui dan antrekan
          </Action>
          <Btn active disabled={busy} on={() => setPending(null)}>
            <T>Kembali</T>
          </Btn>
        </Sheet>
      )}
      {detail && !pending && (
        <Sheet
          title={types[detail.kind][0] + ' · ' + label(detail, online)}
          close={() => open(null)}
        >
          {warning}
          <T b c={sub}>
            {routes[detail.provider].name}
          </T>
          <T selectable>{detail.prompt}</T>
          {!!detail.error && <T c={orange}>{detail.error}</T>}
          {!!detail.answer && (
            <>
              <T b s={18}>
                Draf XIA Agent
              </T>
              <RichAnswer text={detail.answer} />

  {data.office?.enabled &&
    ['review','done'].includes(detail.status) && (
      <Btn
        active
        disabled={busy}
        on={()=>request({
          action:'office-word',
          id:detail.id,
          approved:true
        })}
      >
        <T>Simpan Word (.docx)</T>
      </Btn>
  )}

  {data.office?.enabled &&
    ['review','done'].includes(detail.status) && (

      <Btn
        active
        disabled={busy}
        on={()=>request({
          action:'office-excel',
          id:detail.id,
          approved:true
        })}
      >
        <T>Simpan Excel (.xlsx)</T>
      </Btn>

  )}

  {data.office?.enabled &&
    ['review','done'].includes(detail.status) && (

    <Btn
      active
      disabled={busy}
      on={()=>request({
        action:'office-pptx',
        id:detail.id,
        approved:true
      })}
    >
      <T>Simpan PowerPoint (.pptx)</T>
    </Btn>

  )}

  {data.office?.last?.id===detail.id && (
    <T selectable c={sub}>
      Tersimpan di: {data.office.last.path}
    </T>
  )}
            </>
          )}
          {confirm ? (
            <>
              <T b>Hapus tugas dan hasilnya dari laptop?</T>
              <View style={row}>
                <Btn active on={() => setConfirm(false)}>
                  <T>Batal</T>
                </Btn>
                <Action Icon={Trash2} on={() => change('remove')}>
                  Hapus permanen
                </Action>
              </View>
            </>
          ) : (
            <View style={[row, { flexWrap: 'wrap' }]}>
              {['note', 'review'].includes(detail.status) && (
                <Action Icon={Check} on={() => change('done')}>
                  Selesai
                </Action>
              )}
              {detail.status === 'done' && (
                <Btn active on={() => change('reopen')}>
                  <T>Buka kembali</T>
                </Btn>
              )}
              {['failed', 'note'].includes(detail.status) && (
                <Btn active on={() => change('retry', detail.provider)}>
                  <T>
                    {detail.status === 'failed'
                      ? 'Coba lagi'
                      : 'Antrekan ke Qwen3'}
                  </T>
                </Btn>
              )}
              {detail.status === 'failed' && detail.provider !== 'local' && (
                <Btn active on={() => change('retry')}>
                  <T>Gunakan Qwen3</T>
                </Btn>
              )}
              {detail.status === 'queued' && (
                <Btn active on={() => change('stop')}>
                  <T>Jadikan catatan</T>
                </Btn>
              )}
              {detail.status === 'running' && (
                <T c={sub}>
                  AI sedang menyiapkan draf. Kamu bisa menutup jendela ini.
                </T>
              )}
              {!!detail.answer && (
                <Btn
                  active
                  on={async () => {
                    try {
                      await Clipboard.setStringAsync(detail.answer)
                      setCopied(true)
                    } catch {
                      setError('Pilih teks untuk menyalinnya secara manual.')
                    }
                  }}
                >
                  <Copy size={16} />
                  <T>{copied ? 'Tersalin' : 'Salin hasil'}</T>
                </Btn>
              )}
              {detail.status !== 'running' && (
                <Btn label="Hapus tugas" on={() => setConfirm(true)}>
                  <Trash2 size={19} color={orange} />
                </Btn>
              )}
            </View>
          )}
        </Sheet>
      )}
    </View>
  )
}
export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={[grow, { backgroundColor: paper }]}>
        <StatusBar style="dark" />
        <KeyboardAvoidingView
          style={grow}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Screen />
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  )
}
