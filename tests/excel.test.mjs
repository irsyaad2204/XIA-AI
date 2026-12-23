import test from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'

import {
  makeExcel,
  parseTables
} from '../backend/tools/xia-excel.mjs'

test(
  'Excel menyimpan angka sebagai numeric dan formula sebagai teks',
  async () => {

    const answer = [
      '| Nama | Nominal | Catatan |',
      '| --- | --- | --- |',
      '| Pendapatan | 5000000 | =SUM(A1:A2) |'
    ].join('\n')

    const bytes = await makeExcel(answer)

    const zip = await JSZip.loadAsync(bytes)

    const xml = await zip
      .file('xl/worksheets/sheet1.xml')
      .async('string')

    assert.match(
      xml,
      /<v>5000000<\/v>/
    )

    assert.match(
      xml,
      /=SUM\(A1:A2\)/
    )

    assert.ok(
      !xml.includes('<f>')
    )
  }
)

test(
  'Excel mendukung beberapa tabel dan menolak jawaban tanpa tabel',
  () => {

    const answer = [
      '| Item | Harga |',
      '| --- | --- |',
      '| Buku | 50000 |',
      '',
      '| Nama | Nilai |',
      '| --- | --- |',
      '| Irsyad | 90 |'
    ].join('\n')

    assert.equal(
      parseTables(answer).length,
      2
    )

    assert.throws(() =>
      parseTables('Tidak ada tabel.')
    )
  }
)