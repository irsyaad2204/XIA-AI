import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  validateOfficeNumbers
} from '../backend/tools/xia-office-calculation.mjs'

import {
  buildOfficeAnalysis
} from '../backend/tools/xia-office-analysis.mjs'

function sample(

  revenue = '5000000',

  operating = '2000000',

  other = '500000',

  total = '2500000',

  profit = '2500000'

) {

  return {

    name: 'XIA-test.xlsx',

    ext: 'xlsx',

    truncated: false,

    text: [

      '=== sheet1 ===',

      'A1: Keterangan | B1: Nominal',

      'A2: Pendapatan | B2: ' + revenue,

      'A3: Biaya operasional | B3: ' + operating,

      'A4: Biaya lainnya | B4: ' + other,

      'A5: Total pengeluaran | B5: ' + total,

      'A6: Laba bersih | B6: ' + profit

    ].join('\n')

  }
}

test(
  'Laba sama dengan biaya tetap konsisten',
  () => {

    const r = validateOfficeNumbers(
      sample()
    )

    assert.equal(r.available, true)

    assert.equal(r.consistent, true)

    assert.equal(r.margin, '50%')

    assert.match(r.text, /boleh sama/)

  }
)

test(
  'Memperlihatkan salah hitung',
  () => {

    const r = validateOfficeNumbers(

      sample(
        '5000000',
        '2000000',
        '500000',
        '3000000',
        '2000000'
      )

    )

    assert.equal(r.consistent, false)

    assert.match(
      r.text,
      /TIDAK KONSISTEN/
    )

    assert.equal(r.margin, '50%')

  }
)

test(
  'Margin pendapatan nol tidak terdefinisi',
  () => {

    const r = validateOfficeNumbers(

      sample(
        '0',
        '1',
        '0',
        '1',
        '-1'
      )

    )

    assert.equal(r.consistent, true)

    assert.equal(r.margin, null)

  }
)

test(
  'Menolak format tidak didukung atau data terpotong',
  () => {

    assert.equal(

      validateOfficeNumbers({

        ...sample(),

        truncated: true

      }).available,

      false
    )

    assert.equal(

      validateOfficeNumbers({

        ...sample(),

        text:
          sample().text +
          '\nA7: Pajak | B7: 100000'

      }).available,

      false
    )

    assert.equal(

      validateOfficeNumbers(

        sample(
          '100',
          '-10',
          '20',
          '10',
          '90'
        )

      ).available,

      false
    )

  }
)

test(
  'Desimal dihitung tanpa galat pecahan',
  () => {

    const r = validateOfficeNumbers(

      sample(
        '0.30',
        '0.10',
        '0.10',
        '0.20',
        '0.10'
      )

    )

    assert.equal(r.consistent, true)

    assert.equal(r.margin, '33,33%')

  }
)

test(
  'Prompt berisi fakta otomatis dan mempertahankan batas server',
  () => {

    const r = buildOfficeAnalysis(
      sample(),
      'data'
    )

    assert.match(

      r.prompt,

      /HASIL PERHITUNGAN JAVASCRIPT/

    )

    assert.equal(

      r.validation.consistent,

      true

    )

    const long = buildOfficeAnalysis(

      {
        ...sample(),
        text: '日本語😀'.repeat(3000)
      },

      'summary'

    )

    assert.ok(
      long.prompt.length <= 3000
    )

    assert.ok(

      Buffer.byteLength(

        JSON.stringify({

          riwayat: [],
          memory: '',
          pesan: long.prompt

        })

      ) <= 5000

    )

  }
)