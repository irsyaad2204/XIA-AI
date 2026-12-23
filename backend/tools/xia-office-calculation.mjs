const labels = new Map([

  ['pendapatan', 'revenue'],
  ['total pendapatan', 'revenue'],

  ['biaya operasional', 'operating'],
  ['beban operasional', 'operating'],

  ['biaya lainnya', 'other'],
  ['beban lainnya', 'other'],

  ['total pengeluaran', 'total'],
  ['total biaya', 'total'],

  ['laba bersih', 'profit']

])

// Konversi angka ke fixed-point BigInt
// Menghindari kesalahan floating-point

function amount(s) {

  const m =
    /^(-?)(\d{1,15})(?:\.(\d{1,2}))?$/.exec(s)

  if (!m) return null

  const n =
    BigInt(m[2]) * 100n +
    BigInt((m[3] || '').padEnd(2, '0'))

  return m[1] === '-' ? -n : n
}

function format(n) {

  const sign = n < 0n ? '-' : ''

  const value = n < 0n ? -n : n

  const whole = (value / 100n)
    .toString()
    .replace(
      /\B(?=(\d{3})+(?!\d))/g,
      '.'
    )

  const rest = value % 100n

  return sign + whole + (
    rest
      ? ',' + rest.toString().padStart(2, '0')
      : ''
  )
}

function margin(profit, revenue) {

  if (revenue === 0n) {

    return null

  }

  const numerator = profit * 10000n

  const absolute =
    numerator < 0n
      ? -numerator
      : numerator

  const rounded =
    (absolute + revenue / 2n) / revenue

  return format(
    numerator < 0n
      ? -rounded
      : rounded
  ) + '%'
}

function unavailable(reason) {

  return {
    available: false,
    reason
  }

}

export function validateOfficeNumbers(doc) {

  if (doc?.ext !== 'xlsx') {

    return unavailable(
      'Validasi numerik otomatis hanya untuk ringkasan Excel yang didukung.'
    )

  }

  if (doc.truncated) {

    return unavailable(
      'Dokumen terbaca sebagian. Validasi keseluruhan tidak dilakukan.'
    )

  }

  const lines = String(doc.text || '')

    .split(/\r?\n/)

    .map(s => s.trim())

    .filter(Boolean)

  if (

    lines.length !== 7 ||

    !/^=== sheet\d+ ===$/.test(lines[0])

  ) {

    return unavailable(
      'Struktur bukan ringkasan satu worksheet dengan lima baris keuangan.'
    )

  }

  const header =
    /^A([1-9]\d*): Keterangan \| B\1: Nominal$/i
      .exec(lines[1])

  if (!header) {

    return unavailable(
      'Kolom Keterangan dan Nominal tidak ditemukan.'
    )

  }

  const values = new Map()

  let last = Number(header[1])

  for (const line of lines.slice(2)) {

    const m =
      /^A([1-9]\d*): ([^|]+?) \| B\1: (-?\d{1,15}(?:\.\d{1,2})?)$/i
        .exec(line)

    if (
      !m ||
      Number(m[1]) <= last
    ) {

      return unavailable(
        'Baris, kolom, atau nilai tidak sesuai format yang didukung.'
      )

    }

    last = Number(m[1])

    const key = labels.get(

      m[2]

        .trim()

        .toLowerCase()

        .replace(/\s+/g, ' ')

    )

    const val = amount(m[3])

    if (
      !key ||
      values.has(key) ||
      val === null
    ) {

      return unavailable(
        'Kategori tidak dikenali atau ada baris ganda.'
      )

    }

    values.set(key, val)
  }

  if (values.size !== 5) {

    return unavailable(
      'Data tidak lengkap.'
    )

  }

  // Mengambil angka dari dokumen

  const revenue =
    values.get('revenue')

  const operating =
    values.get('operating')

  const other =
    values.get('other')

  const reportedTotal =
    values.get('total')

  const reportedProfit =
    values.get('profit')

  if (
    revenue < 0n ||
    operating < 0n ||
    other < 0n
  ) {

    return unavailable(
      'Pendapatan/biaya negatif memerlukan interpretasi manual.'
    )

  }

  // Perhitungan deterministik

  const total =
    operating + other

  const profit =
    revenue - total

  const totalOK =
    total === reportedTotal

  const profitOK =
    profit === reportedProfit

  const percent =
    margin(profit, revenue)

  const consistent =
    totalOK && profitOK

  const linesOut = [

    'Pendapatan: ' +
    format(revenue),

    'Biaya operasional: ' +
    format(operating),

    'Biaya lainnya: ' +
    format(other),

    'Total pengeluaran dihitung: ' +
    format(total) +
    '; tercatat: ' +
    format(reportedTotal) +
    '; ' +
    (
      totalOK
        ? 'KONSISTEN'
        : 'TIDAK KONSISTEN'
    ) +
    '.',

    'Laba bersih dihitung: ' +
    format(profit) +
    '; tercatat: ' +
    format(reportedProfit) +
    '; ' +
    (
      profitOK
        ? 'KONSISTEN'
        : 'TIDAK KONSISTEN'
    ) +
    '.',

    'Margin laba berdasarkan hasil hitung: ' +
    (
      percent === null
        ? 'tidak terdefinisi karena pendapatan nol'
        : percent
    ) +
    '.',

    consistent
      ? 'Semua hubungan aritmatika yang diuji konsisten.'
      : 'Ada selisih pada angka yang tercatat.'

  ]

  if (profit === total) {

    linesOut.push(
      'Laba bersih boleh sama dengan total pengeluaran karena pendapatan sama dengan dua kali pengeluaran.'
    )

  }

  linesOut.push(
    'Berdasarkan lima baris yang tersedia; kelengkapan laporan belum diperiksa.'
  )

  return {

    available: true,

    consistent,

    margin: percent,

    text: linesOut.join('\n')

  }
}