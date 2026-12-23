import JSZip from 'jszip'
import path from 'node:path'

const MAX_ZIP = 2 * 1024 * 1024
const MAX_XML = 512 * 1024
const MAX_TEXT = 12000

function fail(message) {
  throw Object.assign(
    Error(message),
    { status: 400 }
  )
}

function decode(s = '') {
  return s.replace(
    /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,
    (all, key) => {

      const named = {
        amp: '&',
        lt: '<',
        gt: '>',
        quot: '"',
        apos: "'"
      }

      if (Object.hasOwn(named, key)) {
        return named[key]
      }

      if (!key.startsWith('#')) {
        return all
      }

      const n = key[1].toLowerCase() === 'x'
        ? parseInt(key.slice(2), 16)
        : Number(key.slice(1))

      return (
        Number.isInteger(n) &&
        n >= 32 &&
        n <= 0x10ffff &&
        !(n >= 0xd800 && n <= 0xdfff)
      )
        ? String.fromCodePoint(n)
        : '�'
    }
  )
}

function textTags(xml, tag) {

  const re = new RegExp(
    '<' + tag + '(?=[\\s>])[^>]*>' +
    '([\\s\\S]*?)<\\/' + tag + '>',
    'g'
  )

  return Array.from(
    xml.matchAll(re),
    x => decode(x[1])
  ).join('')
}

async function xmlEntry(zip, name, optional = false) {

  const entry = zip.file(name)

  if (!entry) {

    if (optional) return ''

    fail('Bagian dokumen tidak ditemukan.')
  }

  const xml = await new Promise((resolve, reject) => {

    const stream = entry.internalStream('uint8array')

    const chunks = []
    let size = 0

    stream.on('data', chunk => {

      size += chunk.length

      if (size > MAX_XML) {

        stream.pause()

        reject(
          Object.assign(
            Error('Isi XML terlalu besar untuk pratinjau.'),
            { status: 400 }
          )
        )

      } else {

        chunks.push(Buffer.from(chunk))

      }

    }).on('error', reject)

      .on('end', () => {

        resolve(
          Buffer.concat(chunks).toString('utf8')
        )

      }).resume()

  })

  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) {
    fail('Format XML tidak didukung.')
  }

  return xml
}

// Membaca paragraf Word

function wordText(xml) {

  const paragraphs = [
    ...xml.matchAll(
      /<w:p(?=[\s>])[^>]*>([\s\S]*?)<\/w:p>/g
    )
  ]

  return paragraphs
    .map(p => textTags(p[1], 'w:t'))
    .filter(Boolean)
    .join('\n')
}

// Membaca worksheet Excel

async function excelText(zip) {

  const sharedXml = await xmlEntry(
    zip,
    'xl/sharedStrings.xml',
    true
  )

  const shared = [
    ...sharedXml.matchAll(
      /<si(?=[\s>])[^>]*>([\s\S]*?)<\/si>/g
    )
  ].map(x => textTags(x[1], 't'))

  const sheets = Object.keys(zip.files)
    .filter(n =>
      /^xl\/worksheets\/sheet\d+\.xml$/.test(n)
    )
    .sort((a, b) =>
      a.localeCompare(b, undefined, {
        numeric: true
      })
    )

  if (!sheets.length) {
    fail('Worksheet tidak ditemukan.')
  }

  let output = ''
  let cut = false

  for (const name of sheets.slice(0, 5)) {

    const xml = await xmlEntry(zip, name)

    output +=
      '=== ' +
      path.posix.basename(name, '.xml') +
      ' ===\n'

    let count = 0

    for (const row of xml.matchAll(
      /<row(?=[\s>])[^>]*>([\s\S]*?)<\/row>/g
    )) {

      if (count++ >= 100) {
        cut = true
        break
      }

      const cells = []

      const cellRE =
        /<c(?=[\s>])([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g

      for (const item of row[1].matchAll(cellRE)) {

        if (cells.length >= 30) {
          cut = true
          break
        }

        const body = item[2] || ''

        const addr = item[1]
          .match(/\br="([A-Z]+\d+)"/)?.[1] || '?'

        const type = item[1]
          .match(/\bt="([^"]+)"/)?.[1]

        const formula = body.match(
          /<f(?=[\s>])[^>]*>([\s\S]*?)<\/f>/
        )

        let value = textTags(body, 'v')

        if (type === 'inlineStr') {
          value = textTags(body, 't')
        }

        if (type === 's') {
          value = shared[Number(value)] ?? ''
        }

        if (formula) {
          value =
            '=' + decode(formula[1]) + ' [formula]'
        }

        if (value) {
          cells.push(addr + ': ' + value)
        }
      }

      if (cells.length) {
        output += cells.join(' | ') + '\n'
      }

      if (output.length >= MAX_TEXT) {
        cut = true
        break
      }
    }

    if (output.length >= MAX_TEXT) break

    output += '\n'
  }

  return {
    text: output,
    truncated: cut || sheets.length > 5
  }
}

export async function readOfficeDocument(name, bytes) {

  if (
    !Buffer.isBuffer(bytes) ||
    bytes.length > MAX_ZIP
  ) {
    fail('Dokumen melebihi 2 MB.')
  }

  const ext = path.extname(name).toLowerCase()

  if (!['.docx', '.xlsx'].includes(ext)) {
    fail('Pratinjau mendukung Word dan Excel.')
  }

  const zip = await JSZip.loadAsync(bytes)

  if (Object.keys(zip.files).length > 200) {
    fail('Terlalu banyak bagian dokumen.')
  }

  const result = ext === '.docx'
    ? {
        text: wordText(
          await xmlEntry(zip, 'word/document.xml')
        ),
        truncated: false
      }
    : await excelText(zip)

  const truncated =
    result.truncated ||
    result.text.length > MAX_TEXT

  return {
    name,
    ext: ext.slice(1),
    text: result.text.trim().slice(0, MAX_TEXT),
    truncated
  }
}