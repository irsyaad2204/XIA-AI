import XiaOfficeReader from './XiaOfficeReader'
import React, { useState } from 'react'

import {
  View,
  Text,
  Pressable,
  StyleSheet
} from 'react-native'

const labels = {
  docx: 'Word',
  xlsx: 'Excel',
  pptx: 'PowerPoint'
}

const colors = {
  docx: '#2563eb',
  xlsx: '#15803d',
  pptx: '#c2410c'
}

export default function XiaOfficeFiles({
  data,
  request,
  busy
}) {
  const [files, setFiles] = useState(null)
  const [selected, setSelected] = useState(null)
  const [notice, setNotice] = useState('')
  const [working, setWorking] = useState(false)

  const disabled = busy || working

  async function refresh() {
    setWorking(true)
    setSelected(null)
    setNotice('')

    try {
      const res = await request({
        action: 'office-list'
      })

      if (Array.isArray(res?.officeFiles)) {
        setFiles(res.officeFiles)
      } else {
        setNotice('Daftar dokumen gagal dimuat.')
      }
    } finally {
      setWorking(false)
    }
  }

  async function open() {
    if (!selected || disabled) return

    setWorking(true)
    setNotice('')

    try {
      const ok = await request({
        action: 'office-file-open',
        name: selected.name,
        approved: true
      })

      if (ok === true) {
        setNotice(
          'Windows menerima permintaan buka. Periksa jendela aplikasi.'
        )

        setSelected(null)
      } else {
        setNotice('Dokumen gagal dibuka.')
      }

    } finally {
      setWorking(false)
    }
  }

  function button(label, onPress, off = false) {
    return (
      <Pressable
        accessibilityRole="button"
        disabled={off}
        onPress={onPress}
        style={[
          s.button,
          off && { opacity: 0.45 }
        ]}
      >
        <Text style={s.buttonText}>
          {label}
        </Text>
      </Pressable>
    )
  }

  if (!data.office?.enabled) return null

  return (
    <View style={s.panel}>

      <Text style={s.title}>
        Dokumen Office
      </Text>

      <Text style={s.sub}>
        100 dokumen terbaru dalam xia-office-output
      </Text>

      {button(
        files === null
          ? 'Muat dokumen'
          : 'Muat ulang',
        refresh,
        disabled
      )}

      {!!notice && (
        <Text style={s.sub}>
          {notice}
        </Text>
      )}

      {files?.length === 0 && (
        <Text>
          Belum ada dokumen.
        </Text>
      )}

      {files?.map(f => (
        <View key={f.name} style={s.item}>

          <View style={[
            s.icon,
            { backgroundColor: colors[f.ext] }
          ]}>
            <Text style={s.buttonText}>
              {f.ext.toUpperCase()}
            </Text>
          </View>

          <View style={{ flex: 1, gap: 4 }}>

            <Text style={s.name} selectable>
              {f.name}
            </Text>

            <Text style={s.sub}>
              {labels[f.ext]} · {Math.ceil(f.size / 1024)} KB
            </Text>

            <Text style={s.sub}>
              {new Date(f.modified).toLocaleString('id-ID')}
            </Text>

            <XiaOfficeReader
    file={f}
    request={request}
    disabled={disabled}
  />

  {selected?.name === f.name ? (

              <View style={{ gap: 6 }}>

                <Text style={s.sub}>
                  Buka hanya dokumen yang kamu percayai.
                </Text>

                {button(
                  'Buka di ' + labels[f.ext],
                  open,
                  disabled || !data.apps?.enabled
                )}

                {button(
                  'Batal',
                  () => setSelected(null),
                  disabled
                )}

              </View>

            ) : (

              button(
                'Tinjau buka',
                () => setSelected(f),
                disabled || !data.apps?.enabled
              )

            )}

          </View>

        </View>
      ))}

      {!data.apps?.enabled && (
        <Text style={s.sub}>
          Membuka dokumen memerlukan aplikasi desktop aktif.
        </Text>
      )}

    </View>
  )
}

const s = StyleSheet.create({

  panel: {
    backgroundColor: '#fff',
    padding: 18,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#dce3ef',
    marginTop: 18,
    gap: 12
  },

  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#152439'
  },

  sub: {
    fontSize: 12,
    color: '#52637a'
  },

  item: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#f2f5fb'
  },

  icon: {
    width: 48,
    height: 48,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center'
  },

  name: {
    fontWeight: '600',
    fontSize: 13,
    color: '#18243b'
  },

  button: {
    backgroundColor: '#5744c4',
    padding: 10,
    borderRadius: 8,
    alignItems: 'center'
  },

  buttonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600'
  }

})