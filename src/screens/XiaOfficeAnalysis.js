import React, { useState } from 'react'

import {
  View,
  Text,
  Pressable,
  TextInput,
  ScrollView,
  StyleSheet
} from 'react-native'

const modes = [

  ['summary', 'Ringkas dokumen'],

  ['data', 'Analisis data'],

  ['check', 'Periksa kesalahan'],

  ['custom', 'Instruksi khusus']

]

export default function XiaOfficeAnalysis({
  file,
  request,
  disabled
}) {

  const [mode, setMode] =
    useState('summary')

  const [instruction, setInstruction] =
    useState('')

  const [plan, setPlan] =
    useState(null)

  const [working, setWorking] =
    useState(false)

  const [message, setMessage] =
    useState('')

  const [sent, setSent] =
    useState(false)

  const off = disabled || working

  function reset() {

    setPlan(null)
    setMessage('')
    setSent(false)

  }

  async function prepare() {

    setWorking(true)

    reset()

    try {

      const res = await request({

        action: 'office-analysis-preview',

        name: file.name,

        mode,

        instruction,

        approved: true

      })

      if (
        typeof res?.officeAnalysis?.prompt === 'string'
      ) {

        setPlan(res.officeAnalysis)

      } else {

        setMessage(
          'Gagal menyiapkan analisis.'
        )

      }

    } catch {

      setMessage(
        'Gagal menyiapkan analisis.'
      )

    } finally {

      setWorking(false)

    }
  }

  async function send() {

    if (!plan || off || sent) return

    setWorking(true)

    setMessage('')

    try {

      const ok = await request({

        action: 'office-analyze',

        name: file.name,

        mode,

        instruction,

        prompt: plan.prompt,

        truncated: plan.truncated,

        approved: true

      })

      if (ok === true) {

        setSent(true)

        setMessage(
          'Penjelasan masuk antrean Qwen3. ' +
          'Buka chat terbaru untuk melihat hasil.'
        )

      } else {

        setMessage(
          'Pengiriman gagal. Periksa pesan server.'
        )

      }

    } catch {

      setMessage(
        'Pengiriman gagal.'
      )

    } finally {

      setWorking(false)

    }
  }

  function button(
    label,
    onPress,
    disabled = false,
    active = false
  ) {

    return (

      <Pressable

        accessibilityRole="button"

        disabled={disabled}

        onPress={onPress}

        style={[
          s.button,
          active && s.active,
          disabled && { opacity: 0.5 }
        ]}

      >

        <Text style={[
          s.label,
          active && { color: '#fff' }
        ]}>

          {label}

        </Text>

      </Pressable>

    )
  }

  const verified = plan?.validation

  return (

    <View style={s.panel}>

      <Text style={s.title}>
        Analisis dokumen
      </Text>

      <Text style={s.sub}>
        Validasi dihitung secara lokal.
        Penjelasan Qwen3 bersifat opsional.
      </Text>

      <View style={s.options}>

        {modes.map(([value, label]) => (

          <View key={value}>

            {button(

              label,

              () => {

                setMode(value)

                reset()

              },

              off,

              mode === value

            )}

          </View>

        ))}

      </View>

      {mode === 'custom' && (

        <TextInput

          style={s.input}

          multiline

          maxLength={240}

          editable={!off}

          value={instruction}

          placeholder="Instruksi analisis..."

          onChangeText={v => {

            setInstruction(v)

            reset()

          }}

        />

      )}

      {button(

        'Tinjau dan validasi',

        prepare,

        off ||
        (
          mode === 'custom' &&
          !instruction.trim()
        )

      )}

      {plan && (

        <View style={s.preview}>

          {verified?.available ? (

            <View style={[

              s.verification,

              {
                backgroundColor:
                  verified.consistent
                    ? '#e9f7ef'
                    : '#fff3e0'
              }

            ]}>

              <Text style={[

                s.title,

                {
                  color: verified.consistent
                    ? '#166534'
                    : '#92400e'
                }

              ]}>

                {verified.consistent

                  ? 'Perhitungan konsisten'

                  : 'Ditemukan selisih'

                }

              </Text>

              <Text style={s.sub}>
                Hasil perhitungan JavaScript,
                bukan jawaban AI
              </Text>

              <Text
                style={s.content}
                selectable
              >

                {verified.text}

              </Text>

            </View>

          ) : (

            <Text style={s.sub}>

              {
                verified?.reason ||
                'Validasi otomatis belum tersedia.'
              }

            </Text>

          )}

          <Text style={s.title}>
            Pesan yang akan dikirim ke Qwen3
          </Text>

          {plan.truncated && (

            <Text style={s.sub}>
              Kutipan dokumen dipotong sesuai
              kapasitas chat.
            </Text>

          )}

          <ScrollView

            nestedScrollEnabled

            style={{ maxHeight: 240 }}

          >

            <Text
              selectable
              style={s.content}
            >

              {plan.prompt}

            </Text>

          </ScrollView>

          <Text style={s.sub}>
            Kutipan dan penjelasan AI disimpan
            di chat baru. Hasil AI tetap
            memerlukan tinjauan.
          </Text>

          {button(

            sent
              ? 'Sudah dikirim'
              : 'Setujui dan minta penjelasan Qwen3',

            send,

            off || sent,

            true

          )}

          {button(

            'Tutup hasil',

            reset,

            off

          )}

        </View>

      )}

      {!!message && (

        <Text style={s.sub}>
          {message}
        </Text>

      )}

    </View>

  )
}

const s = StyleSheet.create({

  panel: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#f2f5fb',
    gap: 10
  },

  title: {
    fontSize: 14,
    fontWeight: '700',
    color: '#18243b'
  },

  sub: {
    fontSize: 12,
    color: '#52637a',
    lineHeight: 18
  },

  options: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },

  button: {
    backgroundColor: '#e1e8f6',
    padding: 10,
    borderRadius: 8,
    alignItems: 'center'
  },

  active: {
    backgroundColor: '#5744c4'
  },

  label: {
    fontSize: 12,
    fontWeight: '600',
    color: '#263b7e'
  },

  input: {
    backgroundColor: '#fff',
    borderColor: '#c8d3e8',
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    minHeight: 70,
    color: '#18243b'
  },

  preview: {
    backgroundColor: '#fff',
    padding: 10,
    borderRadius: 8,
    gap: 8
  },

  verification: {
    padding: 12,
    borderRadius: 8,
    gap: 8
  },

  content: {
    fontSize: 13,
    color: '#18243b',
    lineHeight: 20
  }

})