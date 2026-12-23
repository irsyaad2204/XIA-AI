import React, { useState } from 'react'

import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet
} from 'react-native'

export default function XiaWordEditor({
  file,
  request,
  disabled
}) {

  const [oldText, setOldText] =
    useState('')

  const [newText, setNewText] =
    useState('')

  const [plan, setPlan] =
    useState(null)

  const [working, setWorking] =
    useState(false)

  const [message, setMessage] =
    useState('')

  const off = disabled || working

  function change(set, v) {

    set(v)

    setPlan(null)

    setMessage('')

  }

  async function preview() {

    setWorking(true)

    setPlan(null)

    setMessage('')

    try {

      const res = await request({

        action: 'office-word-preview',

        name: file.name,

        oldText,

        newText,

        approved: true

      })

      if (

        typeof res?.officeRevision?.fingerprint
          === 'string'

      ) {

        setPlan(res.officeRevision)

      } else {

        setMessage(
          'Pratinjau gagal. Periksa pesan server.'
        )

      }

    } catch {

      setMessage(
        'Pratinjau gagal.'
      )

    } finally {

      setWorking(false)

    }
  }

  async function save() {

    if (!plan || off) return

    setWorking(true)

    setMessage('')

    try {

      const res = await request({

        action: 'office-word-save',

        name: file.name,

        oldText,

        newText,

        fingerprint: plan.fingerprint,

        approved: true

      })

      if (res?.officeSaved?.name) {

        setPlan(null)

        setOldText('')

        setNewText('')

        setMessage(

          'Salinan tersimpan: ' +

          res.officeSaved.name +

          '. Muat ulang daftar dokumen untuk membukanya.'

        )

      } else {

        setMessage(
          'Penyimpanan gagal. Periksa pesan server.'
        )

      }

    } catch {

      setMessage(
        'Penyimpanan gagal.'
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

        onPress={onPress}

        disabled={disabled}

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

  if (file.ext !== 'docx') return null

  return (

    <View style={s.panel}>

      <Text style={s.title}>
        Revisi dokumen Word
      </Text>

      <Text style={s.sub}>
        Ganti teks yang muncul satu kali dalam
        satu bagian teks. Hasil disimpan sebagai
        salinan baru.
      </Text>

      <Text style={s.label}>
        Teks lama
      </Text>

      <TextInput

        style={s.input}

        editable={!off}

        value={oldText}

        maxLength={300}

        placeholder="Salin teks persis dari dokumen"

        onChangeText={v =>
          change(setOldText, v)
        }

      />

      <Text style={s.label}>
        Teks pengganti
      </Text>

      <TextInput

        style={s.input}

        editable={!off}

        value={newText}

        maxLength={1000}

        placeholder="Tulis atau tempel hasil revisi"

        onChangeText={v =>
          change(setNewText, v)
        }

      />

      {button(

        'Tinjau perubahan',

        preview,

        off ||

        !oldText.trim() ||

        !newText.trim() ||

        oldText === newText

      )}

      {plan && (

        <View style={s.preview}>

          <Text style={s.label}>
            Sebelum
          </Text>

          <Text
            selectable
            style={s.before}
          >

            {plan.before}

          </Text>

          <Text style={s.label}>
            Sesudah
          </Text>

          <Text
            selectable
            style={s.after}
          >

            {plan.after}

          </Text>

          <Text style={s.sub}>
            File asli tidak ditimpa.
          </Text>

          {button(

            'Setujui dan simpan salinan',

            save,

            off,

            true

          )}

          {button(

            'Batal',

            () => setPlan(null),

            off

          )}

        </View>

      )}

      {!!message && (

        <Text
          selectable
          style={s.sub}
        >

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
    gap: 9
  },

  title: {
    fontSize: 14,
    fontWeight: '700',
    color: '#18243b'
  },

  sub: {
    fontSize: 12,
    lineHeight: 18,
    color: '#52637a'
  },

  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#263b7e'
  },

  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#c8d3e8',
    borderRadius: 8,
    padding: 10,
    color: '#18243b'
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

  preview: {
    backgroundColor: '#fff',
    padding: 10,
    borderRadius: 8,
    gap: 8
  },

  before: {
    backgroundColor: '#fff1f2',
    padding: 10,
    borderRadius: 6,
    color: '#9f1239'
  },

  after: {
    backgroundColor: '#e9f7ef',
    padding: 10,
    borderRadius: 6,
    color: '#166534'
  }

})