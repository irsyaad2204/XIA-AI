import JSZip from 'jszip'

const NS =
  'http://schemas.openxmlformats.org/spreadsheetml/2006/main'

const REL =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

const PKG =
  'http://schemas.openxmlformats.org/package/2006/relationships'

const XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'

function fail(message) {
  throw Object.assign(
    new Error(message),
    { status: 400 }
  )
}

function escapeXml(v) {
  return String(v)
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

function cleanCell(s) {
  return s
    .replace(/^\*\*([\s\S]+)\*\*$/, '$1')
    .replace(/^`([\s\S]+)`$/, '$1')
    .trim()
}

// Memisahkan kolom Markdown

function splitRow(line) {
  const s = line.trim()
  const cells = []

  let cell = ''
  let pipes = 0

  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') {
      cell += '|'
      i++

    } else if (s[i] === '|') {
      cells.push(cell.trim())
      cell = ''
      pipes++

    } else {
      cell += s[i]
    }
  }

  cells.push(cell.trim())

  if (!pipes) return null

  if (s.startsWith('|'))
    cells.shift()

  if (s.endsWith('|') && cells.at(-1) === '')
    cells.pop()

  return cells
}

// Membaca tabel dari jawaban AI

export function parseTables(text) {
  if (
    typeof text !== 'string' ||
    Buffer.byteLength(text) > 100000
  ) {
    fail(
      'Jawaban tidak valid atau melebihi 100 KB.'
    )
  }

  const lines = text
    .replace(
      /^\s*```(?:markdown|md)\s*\r?\n([\s\S]*?)\r?\n```\s*$/i,
      '$1'
    )
    .split(/\r?\n/)

  let fenced = false
  let total = 0

  const tables = []

  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(?:```|~~~)/.test(lines[i])) {
      fenced = !fenced
      continue
    }

    if (fenced || i + 1 >= lines.length)
      continue

    const head = splitRow(lines[i])
    const sep = splitRow(lines[i + 1])

    if (
      !head ||
      !sep ||
      head.length !== sep.length ||
      !sep.every(x => /^:?-{3,}:?$/.test(x))
    ) continue

    if (
      !head.length ||
      head.length > 40 ||
      head.some(x => !x.trim())
    ) {
      fail(
        'Header tabel harus terisi, maksimal 40 kolom.'
      )
    }

    const rows = [
      head.map(cleanCell)
    ]

    i += 2

    while (i < lines.length) {
      const row = splitRow(lines[i])

      if (!row) break

      if (row.length !== head.length)
        fail('Jumlah kolom tabel tidak konsisten.')

      rows.push(row.map(cleanCell))

      if (rows.length > 251)
        fail('Maksimal 250 baris data per tabel.')

      i++
    }

    i--

    if (rows.length === 1)
      fail('Tabel belum berisi data.')

    total += rows.length * head.length

    if (
      total > 5000 ||
      tables.length >= 8 ||
      rows.some(r =>
        r.some(c => c.length > 2000)
      )
    ) {
      fail('Tabel melebihi batas ekspor.')
    }

    tables.push(rows)
  }

  if (!tables.length) {
    fail(
      'Tidak ada tabel Markdown yang valid. Minta AI membuat tabel terlebih dahulu.'
    )
  }

  return tables
}

// Nomor kolom Excel: A, B, C, ..., AA

function col(n) {
  let out = ''

  for (
    ;
    n > 0;
    n = Math.floor((n - 1) / 26)
  ) {
    out =
      String.fromCharCode(
        65 + (n - 1) % 26
      ) + out
  }

  return out
}

// Angka disimpan sebagai numeric cell,
// sedangkan kode seperti 00123 tetap berupa teks.

function numeric(s) {
  return /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s) &&
    s.replace(/[-.]/g, '').length <= 15 &&
    Number.isFinite(Number(s))
}

function cellXml(value, ref, header) {
  if (!header && numeric(value)) {
    return `
      <c r="${ref}">
        <v>${Number(value)}</v>
      </c>
    `
  }

  // Semua teks, termasuk teks yang diawali "=",
  // diperlakukan sebagai string, bukan formula.

  return `
    <c
      r="${ref}"
      t="inlineStr"
      ${header ? 's="1"' : ''}>

      <is>
        <t xml:space="preserve">${escapeXml(value)}</t>
      </is>

    </c>
  `
}

// Membuat workbook Microsoft Excel

export async function makeExcel(text) {
  const tables = parseTables(text)
  const zip = new JSZip()

  zip.file(
    '[Content_Types].xml',
    XML + `
      <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">

        <Default
          Extension="rels"
          ContentType="application/vnd.openxmlformats-package.relationships+xml"/>

        <Default
          Extension="xml"
          ContentType="application/xml"/>

        <Override
          PartName="/xl/workbook.xml"
          ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>

        <Override
          PartName="/xl/styles.xml"
          ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>

        ${tables.map((_, i) => `
          <Override
            PartName="/xl/worksheets/sheet${i + 1}.xml"
            ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
        `).join('')}

      </Types>
    `
  )

  zip.file(
    '_rels/.rels',
    XML + `
      <Relationships xmlns="${PKG}">

        <Relationship
          Id="rId1"
          Type="${REL}/officeDocument"
          Target="xl/workbook.xml"/>

      </Relationships>
    `
  )

  // Daftar worksheet

  zip.file(
    'xl/workbook.xml',
    XML + `
      <workbook
        xmlns="${NS}"
        xmlns:r="${REL}">

        <bookViews>
          <workbookView/>
        </bookViews>

        <sheets>

          ${tables.map((_, i) => `
            <sheet
              name="Tabel ${i + 1}"
              sheetId="${i + 1}"
              r:id="rId${i + 1}"/>
          `).join('')}

        </sheets>

      </workbook>
    `
  )

  zip.file(
    'xl/_rels/workbook.xml.rels',
    XML + `
      <Relationships xmlns="${PKG}">

        ${tables.map((_, i) => `
          <Relationship
            Id="rId${i + 1}"
            Type="${REL}/worksheet"
            Target="worksheets/sheet${i + 1}.xml"/>
        `).join('')}

        <Relationship
          Id="rId${tables.length + 1}"
          Type="${REL}/styles"
          Target="styles.xml"/>

      </Relationships>
    `
  )

  // Style Excel

  zip.file(
    'xl/styles.xml',
    XML + `
      <styleSheet xmlns="${NS}">

        <fonts count="2">
          <font>
            <sz val="11"/>
            <name val="Calibri"/>
          </font>

          <font>
            <b/>
            <sz val="11"/>
            <color rgb="FFFFFFFF"/>
            <name val="Calibri"/>
          </font>
        </fonts>

        <fills count="3">
          <fill>
            <patternFill patternType="none"/>
          </fill>

          <fill>
            <patternFill patternType="gray125"/>
          </fill>

          <fill>
            <patternFill patternType="solid">
              <fgColor rgb="FF5548C8"/>
              <bgColor indexed="64"/>
            </patternFill>
          </fill>
        </fills>

        <borders count="1">
          <border>
            <left/>
            <right/>
            <top/>
            <bottom/>
            <diagonal/>
          </border>
        </borders>

        <cellStyleXfs count="1">
          <xf
            numFmtId="0"
            fontId="0"
            fillId="0"
            borderId="0"/>
        </cellStyleXfs>

        <cellXfs count="2">

          <xf
            numFmtId="0"
            fontId="0"
            fillId="0"
            borderId="0"
            xfId="0"/>

          <xf
            numFmtId="0"
            fontId="1"
            fillId="2"
            borderId="0"
            xfId="0"
            applyFont="1"
            applyFill="1"/>

        </cellXfs>

        <cellStyles count="1">
          <cellStyle
            name="Normal"
            xfId="0"
            builtinId="0"/>
        </cellStyles>

      </styleSheet>
    `
  )

  // Membuat setiap worksheet

  tables.forEach((rows, i) => {
    const end =
      col(rows[0].length) +
      rows.length

    // Lebar kolom otomatis

    const cols = rows[0]
      .map((_, j) => {
        const width = Math.max(
          12,
          Math.min(
            42,
            Math.max(
              ...rows.map(r => r[j].length)
            ) + 3
          )
        )

        return `
          <col
            min="${j + 1}"
            max="${j + 1}"
            width="${width}"
            customWidth="1"/>
        `
      })
      .join('')

    // Isi tabel

    const body = rows
      .map((r, j) => `
        <row r="${j + 1}">

          ${r.map((v, k) =>
            cellXml(
              v,
              col(k + 1) + (j + 1),
              j === 0
            )
          ).join('')}

        </row>
      `)
      .join('')

    zip.file(
      `xl/worksheets/sheet${i + 1}.xml`,

      XML + `
        <worksheet xmlns="${NS}">

          <dimension ref="A1:${end}"/>

          <sheetViews>
            <sheetView workbookViewId="0">

              <pane
                ySplit="1"
                topLeftCell="A2"
                activePane="bottomLeft"
                state="frozen"/>

              <selection
                pane="bottomLeft"
                activeCell="A2"
                sqref="A2"/>

            </sheetView>
          </sheetViews>

          <sheetFormatPr defaultRowHeight="15"/>

          <cols>${cols}</cols>

          <sheetData>${body}</sheetData>

          <autoFilter ref="A1:${end}"/>

        </worksheet>
      `
    )
  })

  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE'
  })
}