import XiaWordEditor from './XiaWordEditor'
import XiaOfficeAnalysis from './XiaOfficeAnalysis'
import React, { useState } from 'react'

import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet
} from 'react-native'

export default function XiaOfficeReader({
  file,
  request,
  disabled
}) {

  const [preview, setPreview] = useState(null)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')

  async function read() {

    if (preview) {
      setPreview(null)
      return
    }

    setLoading(true)
    setMessage('')

    try {

      const res = await request({
        action: 'office-read',
        name: file.name,
        approved: true
      })

      if (typeof res?.officeRead?.text === 'string') {
        setPreview(res.officeRead)
      } else {
        setMessage('Isi dokumen gagal dibaca.')
      }

    } catch {

      setMessage('Isi dokumen gagal dibaca.')

    } finally {

      setLoading(false)

    }
  }

  if (!['docx', 'xlsx'].includes(file.ext)) {
    return null
  }

  return (
    <View style={{ gap: 8 }}>

      <Pressable
        accessibilityRole="button"
        disabled={disabled || loading}
        onPress={read}
        style={[
          s.button,
          (disabled || loading) && { opacity: 0.5 }
        ]}
      >

        <Text style={s.label}>
          {
            loading
              ? 'Membaca...'
              : preview
                ? 'Tutup isi dokumen'
                : 'Baca isi dokumen'
          }
        </Text>

      </Pressable>

      {!!message && (
        <Text style={s.sub}>
          {message}
        </Text>
      )}

      {preview && (

        <View style={s.panel}>

          <Text style={s.label}>
            Pratinjau lokal
          </Text>

          <ScrollView
            nestedScrollEnabled
            style={{ maxHeight: 320 }}
          >

            <Text
              selectable
              style={s.content}
            >
              {
                preview.text ||
                'Tidak ada teks yang terbaca.'
              }
            </Text>

          </ScrollView>

          {preview.truncated && (
            <Text style={s.sub}>
              Pratinjau dipotong sesuai batas pembacaan.
            </Text>
          )}

          <Text style={s.sub}>
            Pratinjau tidak dikirim otomatis ke model AI.

      </Text>

      <XiaWordEditor

    file={file}

    request={request}

    disabled={disabled||loading}

  />

  <XiaOfficeAnalysis

        file={file}

        request={request}

        disabled={disabled||loading}

      />

        </View>

      )}

    </View>
  )
}

const s = StyleSheet.create({

  button: {
    backgroundColor: '#e1e8f6',
    padding: 10,
    borderRadius: 8,
    alignItems: 'center'
  },

  label: {
    fontWeight: '600',
    fontSize: 13,
    color: '#263b7e'
  },

  sub: {
    fontSize: 12,
    color: '#52637a'
  },

  panel: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#fff',
    gap: 8
  },

  content: {
    fontSize: 13,
    color: '#18243b',
    lineHeight: 20
  }

})