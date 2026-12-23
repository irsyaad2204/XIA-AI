import XiaOfficeFiles from './XiaOfficeFiles'
import React, { useState } from 'react'

import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet
} from 'react-native'

const ink = '#17253a'
const sub = '#607086'
const accent = '#5548c8'

function Button({
  title,
  onPress,
  disabled,
  secondary
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        s.button,
        secondary && s.secondary,
        disabled && { opacity: 0.4 }
      ]}
    >
      <Text style={{
        color: secondary ? ink : '#fff',
        fontWeight: '600'
      }}>
        {title}
      </Text>
    </Pressable>
  )
}

export default function XiaApps({
  data,
  request,
  busy,
  error
}) {
  const [preview, setPreview] = useState(null)
  const [notice, setNotice] = useState('')

  const state = data.apps || {
    apps: [],
    history: [],
    enabled: false
  }

  async function review(app) {
    setPreview(null)
    setNotice('')

    const result = await request({
      action: 'app-preview',
      app
    })

    if (result?.appPreview)
      setPreview(result.appPreview)
  }

  async function open() {
    if (!preview) return

    const p = preview
    setPreview(null)

    const result = await request({
      action: 'app-open',
      app: p.app,
      previewId: p.id,
      approved: true
    })

    if (result) {
      setNotice(
        'Windows menerima permintaan membuka ' +
        p.name +
        '. Periksa jendela aplikasi.'
      )
    }
  }

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={s.content}
    >
      <Text style={s.title}>
        Aplikasi
      </Text>

      <Text style={s.subtitle}>
        Kelola dan buka aplikasi Windows yang didukung.
      </Text>

      {!state.enabled && (
        <View style={s.card}>
          <Text style={s.heading}>
            Akses desktop nonaktif
          </Text>

          <Text style={s.subtitle}>
            Aktifkan XIA_DESKTOP_APPS=1 pada .env
            dan mulai server di Windows tanpa --lan.
          </Text>
        </View>
      )}

      {!!error && (
        <Text style={{ color: '#b42318' }}>
          {error}
        </Text>
      )}

      {!!notice && (
        <Text style={{ color: '#087e91' }}>
          {notice}
        </Text>
      )}

      {preview && (
        <View style={[
          s.card,
          { borderColor: accent }
        ]}>
          <Text style={s.heading}>
            Buka {preview.name}?
          </Text>

          <Text selectable style={s.subtitle}>
            {preview.exe}</Text>

  {!!preview.folder && (
    <Text selectable style={s.subtitle}>
      Workspace: {preview.folder}
    </Text>
  )}

          <Text style={s.subtitle}>
            Persetujuan berlaku 60 detik.
            Tidak ada perintah tambahan
            yang dijalankan.
          </Text>

          <Button
            title="Setujui dan buka"
            onPress={open}
            disabled={busy || !state.enabled}
          />

          <Button
            title="Batal"
            secondary
            onPress={() => setPreview(null)}
            disabled={busy}
          />
        </View>
      )}

      <View style={s.grid}>
        {state.apps.map(app => (
          <View
            key={app.id}
            style={[
              s.card,
              {
                flexGrow: 1,
                flexBasis: 240
              }
            ]}
          >
            <Text style={s.heading}>
              {app.name}
            </Text>

            <Text style={{
              color: app.available
                ? '#087e91'
                : sub
            }}>
              {!state.enabled
                ? 'Nonaktif'
                : app.available
                  ? 'Terdeteksi'
                  : 'Belum terdeteksi'}
            </Text>

            <Button
              title="Tinjau buka"
              disabled={
                busy ||
                !state.enabled ||
                !app.available
              }
              onPress={() => review(app.id)}
            />
          </View>
        ))}
      </View>

      <Text style={s.heading}>
        Aktivitas terakhir
      </Text>

      <View style={s.card}>
        {!state.history.length && (
          <Text style={s.subtitle}>
            Belum ada aktivitas.
          </Text>
        )}

        {state.history.map((item, i) => (
          <View key={i} style={s.entry}>
            <Text style={s.heading}>
              {item.app}
            </Text>

            <Text style={s.subtitle}>
              {new Date(item.created)
                .toLocaleString('id-ID')}
              {' · '}
              {{
                started: 'Proses dimulai',
                failed: 'Gagal memulai',
                pending: 'Permintaan tercatat'
              }[item.outcome]}
            </Text>
          </View>
        ))}
      </View>
    <XiaOfficeFiles
    data={data}
    request={request}
    busy={busy}
  />
  </ScrollView>
  )
}

const s = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#f4f7fc'
  },

  content: {
    width: '100%',
    maxWidth: 1050,
    alignSelf: 'center',
    padding: 24,
    gap: 16
  },

  title: {
    fontSize: 28,
    color: ink,
    fontWeight: '700'
  },

  heading: {
    fontSize: 16,
    color: ink,
    fontWeight: '600'
  },

  subtitle: {
    fontSize: 13,
    color: sub,
    lineHeight: 20
  },

  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12
  },

  card: {
    borderWidth: 1,
    borderColor: '#dce4ef',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 18,
    gap: 12,
    minWidth: 0
  },

  button: {
    backgroundColor: accent,
    borderRadius: 10,
    padding: 12,
    alignItems: 'center'
  },

  secondary: {
    backgroundColor: '#edf1f8'
  },

  entry: {
    gap: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#e9eef6',
    paddingBottom: 12
  }
})