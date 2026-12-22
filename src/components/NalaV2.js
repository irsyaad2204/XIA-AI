import React, { useEffect, useState } from 'react'
import {
  View, Text, TextInput, Pressable, ScrollView
} from 'react-native'

export function MemoryEditor({ value, disabled, onSave }) {
  const [draft, setDraft] = useState(value)
  const [notice, setNotice] = useState('')

  useEffect(() => setDraft(value), [value])

  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: '#607086', lineHeight: 21 }}>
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
        placeholder="Contoh: Saya mahasiswa Informatika. Proyek aktif: XIA Agent, CuacaKu, PneumoAcoustic."
        style={{
          padding: 12,
          borderWidth: 1,
          borderColor: '#dce4ef',
          borderRadius: 10,
          minHeight: 130,
          textAlignVertical: 'top'
        }}
      />

      <Text style={{ color: '#607086' }}>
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
            disabled || draft === value ? '#ddd' : '#5548c8',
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
          backgroundColor: '#17253a',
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
              color: '#f4f7fc',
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
            borderColor: '#dce4ef'
          }}>
            {rows.map((r,n) => (
              <View key={n} style={{
                flexDirection: 'row',
                backgroundColor: n === 0 ? '#edf2fa' : 'white'
              }}>
                {rows[0].map((_,c) => (
                  <Text selectable key={c} style={{
                    width: 150,
                    padding: 8,
                    borderWidth: 0.5,
                    borderColor: '#dce4ef',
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
          backgroundColor: '#dce4ef'
        }}/>
      )
    } else if (s.trim()) {
      blocks.push(
        <Text selectable key={key} style={{
          fontSize: 14,
          lineHeight: 22,
          color: '#17253a'
        }}>
          {inline(s.replace(/^\s*[-*]\s+/, '• '))}
        </Text>
      )
    }
  }

  return <View style={{ gap: 7 }}>{blocks}</View>
}
