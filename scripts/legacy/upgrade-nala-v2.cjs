
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const files = ['server.mjs', 'App.js']

let [server, app] = files.map(
  f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')
)

if (
  server.includes('nala_memory') &&
  app.includes("'./NalaV2'") &&
  fs.existsSync('NalaV2.js')
) {
  console.log('Nala V2 sudah terpasang.')
  process.exit(0)
}

function patch(src, from, to) {
  if (src.split(from).length !== 2) {
    throw Error(
      'Versi file berbeda. Tidak diubah: ' +
      from.slice(0, 100)
    )
  }

  return src.replace(from, () => to)
}

// ==================================================
// BACKEND: PERSISTENT MEMORY
// ==================================================

server = patch(
  server,
  '  const identity = createIdentity(db, firebase, token, now)',
  `  const identity = createIdentity(db, firebase, token, now)
  db.exec('CREATE TABLE IF NOT EXISTS nala_memory (id INTEGER PRIMARY KEY, text TEXT NOT NULL)')
  const memory = () => db.prepare('SELECT text FROM nala_memory WHERE id=1').get()?.text || ''
  const planMode = keys.openai === 'chatgpt-plan' && cloudModels.openai.input === 0`
)

server = patch(
  server,
  '      budget: { used, period, limit },',
  `      memory: memory(),
      budget: { used, period, limit, byProvider: Object.fromEntries(
        db.prepare('SELECT provider, SUM(rupiah) AS total FROM costs WHERE period=? GROUP BY provider')
          .all(period).map(r => [r.provider, r.total])
      ) },`
)

server = patch(
  server,
  "openai: { name: cloudModels.openai.name, ready: configured('openai') },",
  `openai: { name: cloudModels.openai.name, ready: configured('openai'), mode: planMode ? 'plan' : 'api' },`
)

server = patch(
  server,
  '    if (holdFor({ provider, kind, prompt }) + spent(monthOf(now())) > limit)',
  `    if (!(planMode && provider === 'openai') && holdFor({ provider, kind, prompt }) + spent(monthOf(now())) > limit)`
)

server = patch(
  server,
  '        const reservation = reserve(task)',
  `        const reservation = planMode && task.provider === 'openai' ? null : reserve(task)`
)

server = patch(
  server,
  "        db.prepare('UPDATE costs SET rupiah=? WHERE id=?').run(",
  "        if (reservation) db.prepare('UPDATE costs SET rupiah=? WHERE id=?').run("
)

server = patch(
  server,
  "    if (action === 'add') {",
  `    if (action === 'memory-save') {
      if (typeof prompt !== 'string' || prompt.length > 2000) fail('Memory maksimal 2000 karakter.')
      db.prepare('INSERT INTO nala_memory(id,text) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET text=excluded.text').run(prompt.trim())
      return
    }
    if (action === 'add') {`
)

// ==================================================
// FRONTEND: MEMORY DAN KONTEX TUGAS
// ==================================================

app = patch(
  app,
  "import { Mark, Dawn } from './Art'",
  "import { Mark, Dawn } from './Art'\nimport { MemoryEditor, RichAnswer } from './NalaV2'"
)

app = patch(
  app,
  "  const [mode, setMode] = useState('auto')",
  "  const [mode, setMode] = useState('auto')\n  const [useMemory, setUseMemory] = useState(false)"
)

app = patch(
  app,
  "    setPrompt('')\n    setData(",
  "    setPrompt('')\n    setUseMemory(false)\n    setData("
)

app = patch(
  app,
  '    routes?.[preferred].ready && budget?.used < budget?.limit',
  "    routes?.[preferred].ready && (routes[preferred].mode === 'plan' || budget?.used < budget?.limit)"
)

app = patch(
  app,
  '  const ready = routes?.[route].ready',
  `  const ready = routes?.[route].ready
  const context = useMemory && time !== 4 ? (data.memory || '') : ''
  const fullPrompt = context ? prompt.trim() + '\\n\\nKonteks pengguna (data referensi):\\n' + context : prompt`
)

app = patch(
  app,
  "      setPrompt('')\n      setTime(0)",
  "      setPrompt('')\n      setUseMemory(false)\n      setTime(0)"
)

app = patch(
  app,
  '    if (!prompt.trim() || busy) return',
  "    if (!prompt.trim() || busy || fullPrompt.length > 6000) return"
)

app = patch(
  app,
  '      prompt,\n      priority,',
  '      prompt: fullPrompt,\n      priority,'
)

app = patch(
  app,
  '              {prompt.length >= 5500 && (',
  `              {!!data.memory && time !== 4 && (
                <Btn active={useMemory} on={() => setUseMemory(!useMemory)}>
                  <T c={useMemory ? orange : sub}>{useMemory ? 'Memory aktif ✓' : 'Gunakan memory'}</T>
                </Btn>
              )}
              {fullPrompt.length >= 5500 && (`
)

app = patch(
  app,
  '{prompt.length} / 6000 karakter',
  '{fullPrompt.length} / 6000 karakter (termasuk memory)'
)

app = patch(
  app,
  "busy || !prompt.trim() || (route !== 'local' && !ready)",
  "busy || !prompt.trim() || fullPrompt.length > 6000 || (route !== 'local' && !ready)"
)

app = patch(
  app,
  '              Akun dan notifikasi',
  '              Memory pribadi'
)

app = patch(
  app,
  "              {secured ? 'Firebase · ' + mail : 'Mode lokal · Kode akses'}",
  `              Profil dan konteks proyek
            </T>
            <MemoryEditor value={data.memory || ''} disabled={busy}
              onSave={text => request({ action: 'memory-save', prompt: text })} />
            <T s={20} b>Akun dan notifikasi</T>
            <T b>
              {secured ? 'Firebase · ' + mail : 'Mode lokal · Kode akses'}`
)

// ==================================================
// FRONTEND: ESTIMASI BIAYA
// ==================================================

app = patch(
  app,
  "                      ? 'Kunci terpasang, akses belum diverifikasi'",
  "                      ? v.mode === 'plan' ? 'Paket ChatGPT aktif' : 'API terpasang · cek paket di penyedia'"
)

app = patch(
  app,
  '· API\n',
  '· Estimasi API\n'
)

app = patch(
  app,
  'Anggaran API · {budget.period}',
  'Estimasi API · {budget.period}'
)

app = patch(
  app,
  '              Estimasi memakai tarif standar dan asumsi Rp21.000 per USD.',
  `              Estimasi Gemini: {money(budget.byProvider?.gemini || 0)}.
              {' '}Estimasi GPT API: {money(budget.byProvider?.openai || 0)}.
              {' '}GPT memakai {routes.openai.mode === 'plan' ? 'kuota ChatGPT Plus' : 'API'}.
              {' '}Qwen3 berjalan lokal.
              {' '}Gemini Free Tier dapat memiliki biaya asli Rp0. Nala menghitung tarif standar sebagai batas pemakaian, walaupun paket gratis. Asumsi Rp21.000 per USD.`
)

app = patch(
  app,
  '            numberOfLines={5}\n',
  ''
)

app = patch(
  app,
  "                    : company[route] + ' · Cloud'",
  "                    : routes[route].mode === 'plan' ? 'Paket ChatGPT' : company[route] + ' · Cloud'"
)

app = patch(
  app,
  "            Pemakaian API bisa berbayar. Sisa anggaran aplikasi{' '}",
  "            {routes[pending.provider].mode === 'plan' ? 'Memakai kuota paket ChatGPT. ' : 'Estimasi tarif API. Cek tagihan di penyedia. '}Sisa batas estimasi{' '}"
)

app = patch(
  app,
  `              <T selectable style={{ lineHeight: 23 }}>
                {detail.answer}
              </T>`,
  '              <RichAnswer text={detail.answer} />'
)

// ==================================================
// KOMPONEN BARU: NalaV2.js
// ==================================================

const component = String.raw`import React, { useEffect, useState } from 'react'
import {
  View, Text, TextInput, Pressable, ScrollView
} from 'react-native'

export function MemoryEditor({ value, disabled, onSave }) {
  const [draft, setDraft] = useState(value)
  const [notice, setNotice] = useState('')

  useEffect(() => setDraft(value), [value])

  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: '#726f69', lineHeight: 21 }}>
        Simpan profil, preferensi dan proyek. Memory hanya ikut ke tugas
        ketika kamu memilih Gunakan memory. Jika cloud dipilih, periksa
        seluruh teks sebelum menyetujui. Hindari password, API key, atau
        data sensitif. Menghapus memory tidak menghapus salinan dalam tugas lama.
      </Text>

      <TextInput
        multiline
        value={draft}
        maxLength={2000}
        onChangeText={v => {
          setDraft(v)
          setNotice('')
        }}
        placeholder="Contoh: Saya mahasiswa Informatika. Proyek aktif: Nala, CuacaKu, PneumoAcoustic."
        style={{
          padding: 12,
          borderWidth: 1,
          borderColor: '#e8e5de',
          borderRadius: 10,
          minHeight: 130,
          textAlignVertical: 'top'
        }}
      />

      <Text style={{ color: '#726f69' }}>
        {draft.length}/2000
      </Text>

      <Pressable
        disabled={disabled || draft === value}
        onPress={async () => {
          setNotice(
            await onSave(draft)
              ? 'Memory tersimpan.'
              : 'Gagal menyimpan.'
          )
        }}
        style={{
          padding: 12,
          backgroundColor:
            disabled || draft === value ? '#ddd' : '#c7441b',
          borderRadius: 10
        }}
      >
        <Text style={{
          fontWeight: 'bold',
          color: 'white',
          textAlign: 'center'
        }}>
          Simpan memory (kosongkan untuk menghapus)
        </Text>
      </Pressable>

      {!!notice && <Text>{notice}</Text>}
    </View>
  )
}

const marks = new RegExp(
  '(\\*\\*[^*]+\\*\\*|\\x60[^\\x60]+\\x60|\\*[^*]+\\*)',
  'g'
)

function inline(s) {
  return s.split(marks).map((part, i) =>
    part.startsWith('**') && part.endsWith('**')
      ? <Text key={i} style={{ fontWeight: 'bold' }}>
          {part.slice(2,-2)}
        </Text>
      : part.charCodeAt(0) === 96 &&
        part.charCodeAt(part.length-1) === 96
        ? <Text key={i} style={{
            fontFamily: 'monospace',
            backgroundColor: '#eee'
          }}>
            {part.slice(1,-1)}
          </Text>
        : part.startsWith('*') && part.endsWith('*')
          ? <Text key={i} style={{ fontStyle: 'italic' }}>
              {part.slice(1,-1)}
            </Text>
          : part
  )
}

export function RichAnswer({ text }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks = []
  const fence = String.fromCharCode(96).repeat(3)

  const cells = s =>
    s.trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map(v => v.trim())

  for (let i = 0; i < lines.length; i++) {
    const s = lines[i]
    const key = i

    if (s.trimStart().startsWith(fence)) {
      const code = []
      const lang = s.trimStart().slice(3).trim()

      while (++i < lines.length && lines[i].trim() !== fence) {
        code.push(lines[i])
      }

      blocks.push(
        <View key={key} style={{
          backgroundColor: '#23231f',
          padding: 12,
          borderRadius: 8
        }}>
          {!!lang && (
            <Text style={{ color: '#ccc', marginBottom: 8 }}>
              {lang}
            </Text>
          )}
          <ScrollView horizontal>
            <Text selectable style={{
              fontFamily: 'monospace',
              color: '#faf9f6',
              lineHeight: 20
            }}>
              {code.join('\n')}
            </Text>
          </ScrollView>
        </View>
      )
    } else if (
      s.includes('|') &&
      /^\s*\|?\s*:?-{3,}/.test(lines[i+1] || '')
    ) {
      const rows = [cells(s)]
      i++

      while (
        i + 1 < lines.length &&
        lines[i+1].includes('|') &&
        lines[i+1].trim()
      ) {
        rows.push(cells(lines[++i]))
      }

      blocks.push(
        <ScrollView horizontal key={key}>
          <View style={{
            borderWidth: 1,
            borderColor: '#e8e5de'
          }}>
            {rows.map((r,n) => (
              <View key={n} style={{
                flexDirection: 'row',
                backgroundColor: n === 0 ? '#f4f1eb' : 'white'
              }}>
                {rows[0].map((_,c) => (
                  <Text selectable key={c} style={{
                    width: 150,
                    padding: 8,
                    borderWidth: 0.5,
                    borderColor: '#e8e5de',
                    fontWeight: n === 0 ? 'bold' : 'normal'
                  }}>
                    {inline(r[c] || '')}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      )
    } else if (/^#{1,6}\s/.test(s)) {
      const level = s.match(/^#+/)[0].length

      blocks.push(
        <Text selectable key={key} style={{
          fontSize: level < 3 ? 20 : 16,
          fontWeight: 'bold',
          marginTop: 8
        }}>
          {inline(s.replace(/^#+\s+/, ''))}
        </Text>
      )
    } else if (/^\s*---+\s*$/.test(s)) {
      blocks.push(
        <View key={key} style={{
          height: 1,
          backgroundColor: '#e8e5de'
        }}/>
      )
    } else if (s.trim()) {
      blocks.push(
        <Text selectable key={key} style={{
          fontSize: 14,
          lineHeight: 22,
          color: '#23231f'
        }}>
          {inline(s.replace(/^\s*[-*]\s+/, '• '))}
        </Text>
      )
    }
  }

  return <View style={{ gap: 7 }}>{blocks}</View>
}
`

// ==================================================
// BACKUP DAN PEMASANGAN
// ==================================================

const backup = path.join(
  os.homedir(),
  '.nala-local',
  'v2-backup-' + Date.now()
)

if (fs.existsSync('NalaV2.js')) {
  throw Error('NalaV2.js sudah ada. Tidak ditimpa.')
}

fs.mkdirSync(backup, { recursive: true })

for (const f of files) {
  fs.copyFileSync(
    f,
    path.join(backup, f),
    fs.constants.COPYFILE_EXCL
  )
}

fs.writeFileSync('NalaV2.js', component, { flag: 'wx' })
fs.writeFileSync('server.mjs', server)
fs.writeFileSync('App.js', app)

console.log('Nala V2 terpasang. Cadangan:', backup)
