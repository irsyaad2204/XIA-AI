// Uji integrasi opsional. Hanya memakai Ollama di laptop, tanpa menulis ke database pribadi.
import { createAgent } from '../backend/server.mjs'
import assert from 'node:assert/strict'
const app = createAgent({ model: process.env.NALA_MODEL || 'qwen3:4b-instruct' })
await app.check()
for (const [kind, prompt] of [
  [
    'personal',
    'Buat draf pesan singkat dan sopan untuk menanyakan jadwal bimbingan minggu ini. Maksimal dua kalimat.',
  ],
  [
    'code',
    'Apa perbaikan untuk TypeError saat memanggil items.map jika items bernilai undefined di JS? Jawab satu kalimat.',
  ],
  [
    'study',
    'Ringkas dalam satu kalimat dan jangan tambahkan data. Teks: Dua kelompok masing-masing 20 mahasiswa menggunakan dua aplikasi berbeda. Waktu penyelesaian tugas dicatat.',
  ],
]) {
  app.update({ action: 'add', kind, prompt })
  await app.tick()
  const t = app.all()[0]
  console.log(kind, t.status, t.error, t.answer.slice(0, 470))
  assert.equal(t.status, 'review', 'Periksa model dan koneksi lokal ke Ollama.')
  assert.ok(t.answer.trim())
}
app.close()
