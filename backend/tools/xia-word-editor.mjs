import JSZip from 'jszip'
import { createHash } from 'node:crypto'

const MAX_ZIP = 2 * 1024 * 1024
const MAX_PART = 512 * 1024

const allowed = new Set([

  '[Content_Types].xml',
  '_rels/.rels',
  'word/document.xml',
  'word/styles.xml',
  'word/numbering.xml',
  'word/settings.xml',
  'word/fontTable.xml',
  'word/theme/theme1.xml',
  'word/_rels/document.xml.rels',
  'docProps/core.xml',
  'docProps/app.xml'

])

function fail(message) {

  throw Object.assign(
    Error(message),
    { status: 400 }
  )

}

function decode(text) {

  return text.replace(

    /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gim,

    (all, key) => {

      const names = {
        amp: '&',
        lt: '<',
        gt: '>',
        quot: '"',
        apos: "'"
      }

      if (Object.hasOwn(names, key)) {

        return names[key]

      }

      if (!key.startsWith('#')) {

        return all

      }

      const n =
        key[1].toLowerCase() === 'x'
          ? parseInt(key.slice(2), 16)
          : Number(key.slice(1))

      if (

        !Number.isInteger(n) ||

        n < 0 ||

        n > 0x10ffff ||

        (n >= 0xd800 && n <= 0xdfff)

      ) {

        fail(
          'Karakter XML tidak didukung.'
        )

      }

      return String.fromCodePoint(n)

    }
  )
}

function escapeXml(text) {

  return text

    .replaceAll('&', '&amp;')

    .replaceAll('<', '&lt;')

    .replaceAll('>', '&gt;')

    .replaceAll('"', '&quot;')

    .replaceAll("'", '&apos;')

}

function valid(s, max) {

  return (

    typeof s === 'string' &&

    s.length <= max &&

    s.trim() &&

    !/[\u0000-\u001f\u007f\uFFFE\uFFFF]|[\uD800-\uDFFF]/u.test(s)

  )
}

async function readPart(entry, limit) {

  return new Promise((resolve, reject) => {

    const stream =
      entry.internalStream('uint8array')

    const chunks = []

    let size = 0

    stream.on('data', chunk => {

      size += chunk.length

      if (size > limit) {

        stream.pause()

        reject(

          Object.assign(

            Error('Isi dokumen melebihi batas.'),

            { status: 400 }

          )

        )

      } else {

        chunks.push(
          Buffer.from(chunk)
        )

      }

    })

      .on('error', reject)

      .on('end', () => {

        resolve(
          Buffer.concat(chunks)
        )

      })

      .resume()

  })
}

// Mengganti teks tanpa membangun ulang
// seluruh struktur dokumen Word

function changeDocument(
  xml,
  oldText,
  newText
) {

  const re =
    /<w:t(?=[\s>])([^>]*?)>([^<]*)<\/w:t>/g

  let count = 0

  let preview = null

  const changed = xml.replace(

    re,

    (full, attrs, raw) => {

      const text = decode(raw)

      let pos = text.indexOf(oldText)

      if (pos < 0) return full

      while (pos >= 0) {

        count++

        pos = text.indexOf(
          oldText,
          pos + 1
        )

      }

      const start = text.indexOf(oldText)

      const end = start + oldText.length

      const left = text.slice(
        Math.max(0, start - 80),
        start
      )

      const right = text.slice(
        end,
        end + 80
      )

      const leftEllipsis =
        start > 80 ? '…' : ''

      const rightEllipsis =
        text.length - end > 80 ? '…' : ''

      preview = {

        before:

          leftEllipsis +
          left +
          oldText +
          right +
          rightEllipsis,

        after:

          leftEllipsis +
          left +
          newText +
          right +
          rightEllipsis

      }

      const next =

        text.slice(0, start) +

        newText +

        text.slice(end)

      return (

        '<w:t' +

        attrs.replace(

          /\s+xml:space\s*=\s*(["']).*?\1/g,

          ''

        ) +

        ' xml:space="preserve">' +

        escapeXml(next) +

        '</w:t>'

      )
    }
  )

  if (count !== 1) {

    fail(

      count === 0

        ? 'Teks tidak ditemukan dalam satu bagian teks Word.'

        : 'Teks muncul lebih dari sekali. Pilih kutipan yang lebih spesifik.'

    )

  }

  return {

    changed,

    ...preview

  }
}

export async function prepareWordRevision(
  bytes,
  oldText,
  newText
) {

  if (

    !Buffer.isBuffer(bytes) ||

    bytes.length > MAX_ZIP

  ) {

    fail(
      'Dokumen melebihi 2 MB.'
    )

  }

  if (

    !valid(oldText, 300) ||

    !valid(newText, 1000) ||

    oldText === newText

  ) {

    fail(
      'Masukkan teks lama dan teks baru yang berbeda, tanpa baris baru.'
    )

  }

  const zip =
    await JSZip.loadAsync(bytes)

  const entries =
    Object.values(zip.files)
      .filter(e => !e.dir)

  if (entries.length > allowed.size) {

    fail(
      'Struktur dokumen terlalu kompleks.'
    )

  }

  const parts = new Map()

  let sum = 0

  for (const entry of entries) {

    if (

      !allowed.has(entry.name) ||

      (
        entry.unsafeOriginalName &&
        entry.unsafeOriginalName !== entry.name
      )

    ) {

      fail(
        'Bagian dokumen tidak didukung: ' +
        entry.name.slice(0, 80)
      )

    }

    const part = await readPart(

      entry,

      Math.min(
        MAX_PART,
        MAX_ZIP - sum
      )

    )

    sum += part.length

    const xml =
      part.toString('utf8')

    if (

      /<!DOCTYPE|<!ENTITY|TargetMode\s*=\s*["']External["']/i.test(xml)

    ) {

      fail(
        'Dokumen memuat fitur XML atau hubungan eksternal yang tidak didukung.'
      )

    }

    parts.set(
      entry.name,
      part
    )

  }

  if (

    !parts.has('[Content_Types].xml') ||

    !parts.has('_rels/.rels') ||

    !parts.has('word/document.xml')

  ) {

    fail(
      'Paket Word tidak lengkap.'
    )

  }

  const xml =
    parts.get('word/document.xml')
      .toString('utf8')

  if (

    /<(?:[\w.-]+:)?(?:fldSimple|instrText|object|altChunk|control)(?=[\s/>])/i.test(xml)

  ) {

    fail(
      'Field atau objek Word tidak didukung untuk revisi ini.'
    )

  }

  const result = changeDocument(

    xml,

    oldText,

    newText

  )

  const newPart = Buffer.from(
    result.changed,
    'utf8'
  )

  if (

    newPart.length > MAX_PART ||

    sum -
      parts.get('word/document.xml').length +
      newPart.length > MAX_ZIP

  ) {

    fail(
      'Dokumen hasil revisi melebihi batas.'
    )

  }

  parts.set(

    'word/document.xml',

    newPart

  )

  const outputZip = new JSZip()

  for (const [name, data] of parts) {

    outputZip.file(name, data)

  }

  const output =
    await outputZip.generateAsync({

      type: 'nodebuffer',

      compression: 'DEFLATE'

    })

  if (output.length > MAX_ZIP) {

    fail(
      'Dokumen hasil revisi melebihi 2 MB.'
    )

  }

  // Memastikan dokumen dan perubahan
  // tetap sama antara preview dan save

  const fingerprint = createHash('sha256')

    .update(bytes)

    .update(
      JSON.stringify([oldText, newText])
    )

    .digest('hex')

  return {

    before: result.before,

    after: result.after,

    fingerprint,

    output

  }
}