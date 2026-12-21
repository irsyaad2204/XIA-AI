
import React, { useState } from 'react'

import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView
} from 'react-native'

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

const status = {
  queued: 'Antrean',
  running: 'Dikerjakan',
  review: 'Perlu ditinjau',
  done: 'Selesai',
  note: 'Catatan',
  failed: 'Gagal',
  removed: 'Dihapus'
}

const panel = {
  padding: 16,
  gap: 12,
  borderRadius: 14,
  backgroundColor: '#fff',
  borderWidth: 1,
  borderColor: '#e8e5de'
}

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
        backgroundColor: active ? '#c7441b' : '#f1efeb',
        opacity: disabled ? 0.45 : 1
      }}
    >
      <Text style={{
        fontWeight: '600',
        color: active ? '#fff' : '#23231f'
      }}>
        {title}
      </Text>
    </Pressable>
  )
}

function Plan({
  p,
  data,
  request,
  busy
}) {

  const [choices,setChoices] = useState({})
  const [approval,setApproval] = useState('')
  const [confirmDelete,setConfirmDelete] = useState(false)

  const providers = (p.steps || []).map(
    (s,i) => choices[i] || 'local'
  )

  const consentKey = JSON.stringify([
    p.version,
    providers
  ])

  const approved = approval === consentKey

  const ready = providers.every(
    v => v === 'local' || data.routes?.[v]?.ready
  )

  const act = action =>
    request({
      action,
      id: p.id
    })

  return (
    <View style={panel}>

      <Text
        style={{
          fontSize: 17,
          fontWeight: '700'
        }}
        selectable
      >
        {p.goal}
      </Text>

      <Text style={{color:'#726f69'}}>
        {{
          queued: 'Perencana menunggu Qwen3',
          running: 'Qwen3 menyusun rencana',
          ready: 'Tinjau dan tentukan model',
          invalid: 'Format rencana tidak valid',
          failed: 'Perencanaan gagal',
          submitted: 'Subtugas masuk antrean'
        }[p.status]}
      </Text>

      {!!p.error && (
        <Text style={{color:'#ad332a'}}>
          {p.error}
        </Text>
      )}

      {p.status === 'ready' &&
        p.steps.map((s,i) => (

          <View
            key={i}
            style={{
              gap: 8,
              padding: 10,
              backgroundColor: '#faf9f6',
              borderRadius: 10
            }}
          >

            <Text style={{fontWeight:'700'}}>
              {i+1}. {kinds[s.kind]}
            </Text>

            <Text selectable>
              {s.prompt}
            </Text>

            <Text style={{
              fontSize: 12,
              color: '#726f69'
            }}>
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
                  v === 'local' || s.kind !== 'personal'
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

      {p.status === 'ready' && (
        <>

          <Text style={{
            fontSize: 12,
            color: '#726f69'
          }}>
            Pilihan cloud menerima teks subtugas tersebut.
            Qwen3 tetap lokal. Hasil model tidak otomatis
            diteruskan ke penyedia lain.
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

      {p.children?.map((j,i) => (

        <View
          key={j.id}
          style={{
            gap: 6,
            padding: 12,
            backgroundColor: '#faf9f6',
            borderRadius: 10
          }}
        >

          <Text style={{fontWeight:'700'}}>
            {i+1}. {kinds[j.kind] || 'Subtugas'}
            {' · '}
            {names[j.provider] || ''}
            {' · '}
            {status[j.status] || j.status}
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
            <Text selectable>
              {j.answer}
            </Text>
          )}

        </View>
      ))}

      {!!p.children && (
        <Text style={{
          fontSize: 12,
          color: '#726f69'
        }}>
          Hasil ditampilkan bersama. Retry,
          penyelesaian dan penghapusan subtugas
          melalui menu tugas biasa.
        </Text>
      )}

      <Button
        title={
          confirmDelete
            ? 'Konfirmasi hapus rencana (subtugas tetap ada)'
            : 'Hapus rencana'
        }
        disabled={
          busy || p.status === 'running'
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
        Agent Orchestrator
      </Text>

      <Text style={{color:'#726f69'}}>
        Satu instruksi, hingga empat subtugas independen.
        Rencana dibuat oleh Qwen3 di laptop.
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
            minHeight: 110,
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
          <Text style={{color:'#726f69'}}>
            Qwen3 belum online.
            Perencana akan menunggu.
          </Text>
        )}

      </View>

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
