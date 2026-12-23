import { makePowerPoint } from './xia-powerpoint.mjs'
import { makeExcel } from './xia-excel.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import JSZip from 'jszip'

const NS =
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

const declaration =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'

function fail(message, status = 400) {
  throw Object.assign(
    new Error(message),
    { status }
  )
}

function xml(text) {
  return String(text)
    .replace(
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDFFF]/gu,
      '�'
    )
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

// Membentuk teks Word

function run(text, bold = false, code = false) {
  const props = [
    bold ? '<w:b/>' : '',

    code
      ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="20"/>'
      : ''
  ].join('')

  return '<w:r>' +
    (props
      ? '<w:rPr>' + props + '</w:rPr>'
      : '') +
    '<w:t xml:space="preserve">' +
    xml(text) +
    '</w:t></w:r>'
}

// Konversi Markdown dasar

function paragraphs(text) {
  const clean = text.replace(
    /^\s*```(?:markdown|md)\s*\r?\n([\s\S]*?)\r?\n```\s*$/i,
    '$1'
  )

  let code = false

  return clean
    .split(/\r?\n/)
    .map(line => {
      if (/^\s*```/.test(line)) {
        code = !code
        return ''
      }

      let style = 'Normal'

      if (!code) {
        const heading = line.match(
          /^(#{1,6})\s+(.+)$/
        )

        if (heading) {
          style = heading[1].length === 1
            ? 'Heading1'
            : 'Heading2'

          line = heading[2]

        } else {
          line = line.replace(
            /^\s*[-*+]\s+/,
            '• '
          )
        }
      }

      const runs = code
        ? run(line, false, true)
        : line
          .split(/(\*\*[^*]+\*\*)/g)
          .map(x =>
            x.startsWith('**') &&
            x.endsWith('**') &&
            x.length > 4
              ? run(x.slice(2, -2), true)
              : run(x)
          )
          .join('')

      return '<w:p>' +
        '<w:pPr>' +
        '<w:pStyle w:val="' + style + '"/>' +
        '</w:pPr>' +
        runs +
        '</w:p>'

    }).join('')
}

// Membuat file Microsoft Word

export async function makeWord(text) {
  if (
    typeof text !== 'string' ||
    !text.trim() ||
    Buffer.byteLength(text) > 100000
  ) {
    fail(
      'Isi dokumen kosong atau melebihi 100 KB.'
    )
  }

  const zip = new JSZip()

  zip.file(
    '[Content_Types].xml',
    declaration + `
      <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">

        <Default
          Extension="rels"
          ContentType="application/vnd.openxmlformats-package.relationships+xml"/>

        <Default
          Extension="xml"
          ContentType="application/xml"/>

        <Override
          PartName="/word/document.xml"
          ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>

        <Override
          PartName="/word/styles.xml"
          ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>

      </Types>
    `
  )

  zip.file(
    '_rels/.rels',
    declaration + `
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">

        <Relationship
          Id="rId1"
          Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument"
          Target="word/document.xml"/>

      </Relationships>
    `
  )

  zip.file(
    'word/_rels/document.xml.rels',
    declaration + `
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">

        <Relationship
          Id="rId1"
          Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles"
          Target="styles.xml"/>

      </Relationships>
    `
  )

  // Style dokumen

  zip.file(
    'word/styles.xml',
    declaration + `
      <w:styles xmlns:w="${NS}">

        <w:style
          w:type="paragraph"
          w:default="1"
          w:styleId="Normal">

          <w:name w:val="Normal"/>

          <w:pPr>
            <w:spacing
              w:after="140"
              w:line="276"
              w:lineRule="auto"/>
          </w:pPr>

          <w:rPr>
            <w:rFonts
              w:ascii="Calibri"
              w:hAnsi="Calibri"/>
            <w:color w:val="17253A"/>
            <w:sz w:val="22"/>
          </w:rPr>

        </w:style>

        <w:style
          w:type="paragraph"
          w:styleId="Heading1">

          <w:name w:val="heading 1"/>
          <w:basedOn w:val="Normal"/>
          <w:next w:val="Normal"/>
          <w:qFormat/>

          <w:pPr>
            <w:keepNext/>
            <w:spacing
              w:before="300"
              w:after="150"/>
            <w:outlineLvl w:val="0"/>
          </w:pPr>

          <w:rPr>
            <w:b/>
            <w:color w:val="17253A"/>
            <w:sz w:val="32"/>
          </w:rPr>

        </w:style>

        <w:style
          w:type="paragraph"
          w:styleId="Heading2">

          <w:name w:val="heading 2"/>
          <w:basedOn w:val="Normal"/>
          <w:next w:val="Normal"/>
          <w:qFormat/>

          <w:pPr>
            <w:keepNext/>
            <w:spacing
              w:before="220"
              w:after="120"/>
            <w:outlineLvl w:val="1"/>
          </w:pPr>

          <w:rPr>
            <w:b/>
            <w:color w:val="17253A"/>
            <w:sz w:val="26"/>
          </w:rPr>

        </w:style>

      </w:styles>
    `
  )

  // Isi dokumen

  zip.file(
    'word/document.xml',
    declaration + `
      <w:document xmlns:w="${NS}">
        <w:body>

          ${paragraphs(text)}

          <w:sectPr>

            <w:pgSz
              w:w="11906"
              w:h="16838"/>

            <w:pgMar
              w:top="1440"
              w:right="1440"
              w:bottom="1440"
              w:left="1440"
              w:header="720"
              w:footer="720"
              w:gutter="0"/>

          </w:sectPr>

        </w:body>
      </w:document>
    `
  )

  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE'
  })
}

const equal = (a, b) =>
  process.platform === 'win32'
    ? a.toLowerCase() === b.toLowerCase()
    : a === b

// Pengelola penyimpanan Office

export function createOffice(folder = '') {
  let root = ''
  let last = null

  if (folder) {
    if (
      !path.isAbsolute(folder) ||
      path.basename(folder).toLowerCase() !==
        'xia-office-output'
    ) {
      fail(
        'XIA_OFFICE_ROOT harus folder absolut bernama xia-office-output.'
      )
    }

    try {
      root = fs.realpathSync(folder)

      if (
        !fs.statSync(root).isDirectory() ||
        !equal(root, path.resolve(folder))
      ) {
        throw Error()
      }

    } catch {
      fail(
        'Buat folder xia-office-output asli dahulu.'
      )
    }
  }

  function state() {
    return {
      enabled: !!root,
      last
    }
  }

  async function saveDocument(id, text, make, ext) {
    if (!root)
      fail('Ekspor Office belum aktif.', 403)

    const bytes = await make(text)

    if (!equal(fs.realpathSync(root), root)) {
      fail(
        'Folder Office berubah. Mulai ulang server.'
      )
    }

    const name =
      'XIA-' +
      Date.now() +
      '-' +
      randomUUID().slice(0, 8) +
      '.' + ext

    const dest = path.join(root, name)

    // Tidak menimpa file yang sudah ada

    await fs.promises.writeFile(
      dest,
      bytes,
      { flag: 'wx' }
    )

    last = {
      id,
      name,
      path: dest
    }

    return last
  }

  return {
    state,

    savePowerPoint: (id,text)=>
      saveDocument(
        id,
        text,
        makePowerPoint,
        'pptx'
      ),

    saveWord: (id,text)=>
      saveDocument(
        id,
        text,
        makeWord,
        'docx'
      ),

    saveExcel: (id,text)=>
      saveDocument(
        id,
        text,
        makeExcel,
        'xlsx'
      )
  }
}