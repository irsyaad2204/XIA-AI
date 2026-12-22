
import React, {useState} from 'react'

import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView
} from 'react-native'

import * as Clipboard from 'expo-clipboard'
import {RichAnswer} from '../components/NalaV2'

const names = {
  local: 'Qwen3',
  openai: 'GPT',
  gemini: 'Gemini',
  claude: 'Claude'
}

const kinds = {
  code: 'Coding',
  study: 'Kuliah',
  personal: 'Pribadi'
}

const states = {
  queued: 'Antrean',
  running: 'Dikerjakan',
  review: 'Perlu ditinjau',
  done: 'Selesai',
  note: 'Catatan',
  failed: 'Gagal',
  removed: 'Dihapus'
}

const planStates = {
  queued: 'Perencana menunggu Qwen3',
  running: 'Qwen3 menyusun rencana',
  ready: 'Tinjau dan tentukan model',
  invalid: 'Format rencana tidak valid',
  failed: 'Perencanaan gagal',
  submitted: 'Subtugas masuk antrean',
  processing: 'Subtugas sedang diproses',
  completed: 'Semua draf tersedia',
  blocked: 'Ada subtugas yang belum menghasilkan draf'
}

const panel = {
  padding: 16,
  gap: 12,
  borderRadius: 14,
  backgroundColor: '#fff',
  borderWidth: 1,
  borderColor: '#dce4ef'
}

const section = {
  padding: 12,
  gap: 8,
  borderRadius: 10,
  backgroundColor: '#f4f7fc'
}

const muted = {
  fontSize: 12,
  color: '#607086'
}

// Komponen tombol

function Button({
  title,
  onPress,
  disabled,
  active
}) {

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        padding: 10,
        borderRadius: 9,
        backgroundColor: active
          ? '#5548c8'
          : '#eef2f8',
        opacity: disabled ? 0.45 : 1
      }}
    >

      <Text style={{
        fontWeight: '600',
        color: active ? '#fff' : '#17253a'
      }}>
        {title}
      </Text>

    </Pressable>
  )
}

// Progress pekerjaan

function Progress({progress}) {

  const {
    total,
    completed,
    running,
    queued,
    blocked
  } = progress

  if (!total) return null

  return (

    <View style={{gap:6}}>

      <View style={{
        flexDirection: 'row',
        justifyContent: 'space-between'
      }}>

        <Text style={{fontWeight:'700'}}>
          {completed}/{total} draf tersedia
        </Text>

        <Text>
          {Math.round(completed/total*100)}%
        </Text>

      </View>

      <View
        accessibilityRole="progressbar"
        accessibilityValue={{
          min: 0,
          max: total,
          now: completed
        }}
        style={{
          height: 8,
          borderRadius: 8,
          backgroundColor: '#dce4ef',
          overflow: 'hidden'
        }}
      >

        <View style={{
          height: 8,
          width: (completed/total*100)+'%',
          backgroundColor: '#16836e'
        }}/>

      </View>

      <Text style={muted}>
        {running} dikerjakan
        {' · '}
        {queued} antrean
        {' · '}
        {blocked} terhambat
      </Text>

    </View>
  )
}

// Tampilan rencana Agent

function Plan({
  p,
  data,
  request,
  busy
}) {

  const [choices,setChoices] = useState({})
  const [approval,setApproval] = useState('')
  const [confirmDelete,setConfirmDelete] = useState(false)
  const [expanded,setExpanded] = useState({})
  const [notice,setNotice] = useState('')
  const [showSummary,setShowSummary] = useState(true)

  const providers = (p.steps || []).map(
    (s,i) => choices[i] || 'local'
  )

  const consentKey = JSON.stringify([
    p.version,
    providers
  ])

  const approved =
    approval === consentKey

  const ready = providers.every(
    v =>
      v === 'local' ||
      data.routes?.[v]?.ready
  )

  const review = p.review || {}

  const rawReview = review.answer || ''
  const outerMarkdown = /^\s*\x60{3}(?:markdown|md)[ \t]*\r?\n/i

  const reviewText = outerMarkdown.test(rawReview)
    ? rawReview.replace(outerMarkdown, '')
        .replace(/\r?\n\x60{3}[ \t]*\s*$/, '')
    : rawReview

  const act = action =>
    request({
      action,
      id: p.id
    })

  // Salin seluruh hasil ke clipboard

  async function copyAll() {

    const parts = [

      'Tujuan: '+p.goal,

      'Draf AI — belum diverifikasi.',

      ...(review.answer ? [
        'Ringkasan dan pemeriksaan Qwen3:\n' +
        (
          review.partial
            ? 'Catatan: pemeriksaan hanya mencakup kutipan terbatas.\n'
            : ''
        ) +
        review.answer
      ] : []),

      ...p.children.map((j,i) =>
        'Subtugas '+(i+1)+' · '+
        (names[j.provider] || '')+
        '\n'+
        (j.prompt || '')+
        '\n\n'+
        (j.answer || 'Belum ada hasil')
      )
    ]

    try {

      await Clipboard.setStringAsync(
        parts.join('\n\n')
      )

      setNotice('Draf tersalin.')

    } catch {

      setNotice(
        'Gagal menyalin. Pilih teks secara manual.'
      )
    }
  }

  return (

    <View style={[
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

      <Text
        style={{
          fontSize: 17,
          fontWeight: '700'
        }}
        selectable
      >
        {p.goal}
      </Text>

      <Text style={{color:'#607086'}}>
        {planStates[p.status] || p.status}
      </Text>

      {!!p.error && (
        <Text style={{color:'#ad332a'}}>
          {p.error}
        </Text>
      )}

      {!!p.progress && (
        <Progress progress={p.progress}/>
      )}

      {/* Pemilihan model */}

      {p.status === 'ready' &&
        p.steps.map((s,i) => (

          <View key={i} style={section}>

            <Text style={{fontWeight:'700'}}>
              {i+1}. {kinds[s.kind]}
            </Text>

            <Text selectable>
              {s.prompt}
            </Text>

            <Text style={muted}>
              Saran: {
                s.kind === 'code'
                  ? 'GPT'
                  : s.kind === 'study'
                    ? 'Gemini'
                    : 'Qwen3'
              } · Default Qwen3
            </Text>

            <View style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 6
            }}>

              {Object.keys(names)
                .filter(v =>
                  v === 'local' ||
                  s.kind !== 'personal'
                )
                .map(v => (

                  <Button
                    key={v}
                    title={names[v]}
                    active={providers[i] === v}
                    disabled={
                      busy ||
                      (
                        v !== 'local' &&
                        !data.routes?.[v]?.ready
                      )
                    }
                    onPress={() => {

                      setChoices(old => ({
                        ...old,
                        [i]: v
                      }))

                      setApproval('')
                    }}
                  />

                ))}

            </View>

          </View>
        ))}

      {/* Persetujuan delegasi */}

      {p.status === 'ready' && (

        <>

          <Text style={muted}>
            Pilihan cloud menerima teks subtugas tersebut.
            Qwen3 tetap lokal.
          </Text>

          <Button
            title={
              approved
                ? '✓ Rencana dan tujuan model disetujui'
                : 'Setujui instruksi dan tujuan semua model'
            }
            active={approved}
            disabled={busy}
            onPress={() =>
              setApproval(
                approved ? '' : consentKey
              )
            }
          />

          <Button
            title="Jalankan semua subtugas"
            active
            disabled={
              busy || !approved || !ready
            }
            onPress={async () => {

              if (await request({
                action: 'plan-submit',
                id: p.id,
                providers,
                version: p.version,
                approved: true
              })) {

                setApproval('')
              }
            }}
          />

        </>
      )}

      {['invalid','failed'].includes(p.status) && (

        <Button
          title="Ulangi perencanaan"
          disabled={busy}
          onPress={() => {
            setChoices({})
            setApproval('')
            act('plan-retry')
          }}
        />

      )}

      {/* Hasil aggregation dan quality control */}

      {!!p.children && (

        <View style={section}>

          <Text style={{
            fontSize: 16,
            fontWeight: '700'
          }}>
            Ringkasan dan pemeriksaan Qwen3
          </Text>

          <Text style={muted}>
            Pemeriksaan teks lokal, bukan verifikasi
            fakta eksternal atau eksekusi kode.
          </Text>

          {review.status === 'none' && (
            <Text>
              {p.status === 'completed'
                ? 'Siap digabungkan.'
                : 'Menunggu semua subtugas menghasilkan draf.'}
            </Text>
          )}

          {review.status === 'queued' && (
            <Text>
              Menunggu worker Qwen3.
            </Text>
          )}

          {review.status === 'running' && (
            <Text>
              Qwen3 sedang memeriksa hasil.
            </Text>
          )}

          {review.status === 'stale' && (

            <Text style={{color:'#ad332a'}}>
              Subtugas berubah.
              Pemeriksaan lama tidak lagi berlaku.
            </Text>

          )}

          {!!review.error && (
            <Text style={{color:'#ad332a'}}>
              {review.error}
            </Text>
          )}

          {!!review.partial &&
            review.status !== 'stale' && (

              <Text style={muted}>
                Konteks terbatas: pemeriksaan menggunakan
                kutipan. Draf asli tetap lengkap.
              </Text>

            )}

          {!!review.answer && (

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

          )}

          {review.canStart && (

            <Button
              title="Gabungkan dan periksa hasil"
              active
              disabled={busy}
              onPress={() => request({
                action: 'plan-review',
                id: p.id,
                version: review.version
              })}
            />

          )}

          {!data.online && review.canStart && (

            <Text style={muted}>
              Qwen3 offline.
              Pemeriksaan akan menunggu.
            </Text>

          )}

          {p.status === 'completed' && (

            <Button
              title="Salin semua draf dan ringkasan"
              disabled={busy}
              onPress={copyAll}
            />

          )}

          {!!notice && (
            <Text style={muted}>
              {notice}
            </Text>
          )}

        </View>
      )}

      {/* Hasil tiap subtugas */}

      {p.children?.map((j,i) => (

        <View key={j.id} style={section}>

          <Text style={{fontWeight:'700'}}>
            {i+1}. {kinds[j.kind] || 'Subtugas'}
            {' · '}
            {names[j.provider] || ''}
            {' · '}
            {states[j.status] || j.status}
          </Text>

          {!!j.prompt && (
            <Text selectable>
              {j.prompt}
            </Text>
          )}

          {!!j.error && (
            <Text style={{color:'#ad332a'}}>
              {j.error}
            </Text>
          )}

          {!!j.answer && (

            <>

              <Button
                title={
                  expanded[j.id]
                    ? 'Sembunyikan hasil'
                    : 'Lihat hasil'
                }
                onPress={() =>
                  setExpanded(old => ({
                    ...old,
                    [j.id]: !old[j.id]
                  }))
                }
              />

              {!!expanded[j.id] && (

                <RichAnswer text={j.answer}/>

              )}

            </>

          )}

        </View>

      ))}

      {!!p.children && (

        <Text style={muted}>
          Retry, penyelesaian manual, dan penghapusan
          subtugas melalui menu tugas biasa.
        </Text>

      )}

      {/* Hapus rencana */}

      <Button
        title={
          confirmDelete
            ? 'Konfirmasi hapus rencana (subtugas tetap ada)'
            : 'Hapus rencana'
        }
        disabled={
          busy ||
          p.status === 'running' ||
          review.active
        }
        onPress={() =>
          confirmDelete
            ? act('plan-delete')
            : setConfirmDelete(true)
        }
      />

      {confirmDelete && (

        <Button
          title="Batal"
          disabled={busy}
          onPress={() => setConfirmDelete(false)}
        />

      )}

    </View>
  )
}

// Halaman utama Agent Orchestrator

export default function XiaOrchestrator({
  data,
  request,
  busy,
  error
}) {

  const [prompt,setPrompt] = useState('')

  return (

    <ScrollView
      keyboardShouldPersistTaps="handled"
      style={{flex:1}}
      contentContainerStyle={{
        padding: 18,
        gap: 14,
        width: '100%',
        maxWidth: 1050,
        alignSelf: 'center'
      }}
    >

      <Text style={{
        fontSize: 26,
        fontWeight: '700'
      }}>
        Workspace Agent
      </Text>

      <Text style={{color:'#607086'}}>
        Satu instruksi, hingga empat subtugas independen.
        Rencana dan pemeriksaan dibuat oleh Qwen3 di laptop.
      </Text>

      {!!error && (

        <Text style={{color:'#ad332a'}}>
          {error}
        </Text>

      )}

      <View style={panel}>

        <TextInput
          multiline
          maxLength={2400}
          value={prompt}
          editable={!busy}
          onChangeText={setPrompt}
          style={{
            minHeight:120,
            padding:12,
            borderWidth:1,
            borderColor:'#dce4ef',
            borderRadius:12,
            color:'#17253a',
            textAlignVertical: 'top',
            fontSize: 16
          }}
          placeholder="Contoh: Susun rencana coding REST API dan draf kajian literatur PneumoAcoustic."
        />

        <Button
          title="Susun rencana"
          active
          disabled={
            busy || !prompt.trim()
          }
          onPress={async () => {

            if (await request({
              action: 'plan-new',
              prompt
            })) {

              setPrompt('')
            }
          }}
        />

        {!data.online && (

          <Text style={muted}>
            Qwen3 belum online.
            Perencana akan menunggu.
          </Text>

        )}

      </View>

      {!!data.plans?.length&&(
        <Text style={{
          fontSize:18,
          fontWeight:'700',
          color:'#17253a'
        }}>
          Rencana pekerjaan ({data.plans.length})
        </Text>
      )}

      {(data.plans || []).map(p => (

        <Plan
          key={p.id}
          p={p}
          data={data}
          request={request}
          busy={busy}
        />

      ))}

    </ScrollView>
  )
}
