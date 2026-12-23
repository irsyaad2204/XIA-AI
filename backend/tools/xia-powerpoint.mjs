import JSZip from 'jszip'

const X =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'

const A =
  'http://schemas.openxmlformats.org/drawingml/2006/main'

const P =
  'http://schemas.openxmlformats.org/presentationml/2006/main'

const R =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

const PKG =
  'http://schemas.openxmlformats.org/package/2006/relationships'

const N =
  `xmlns:a="${A}" xmlns:p="${P}" xmlns:r="${R}"`

// Ukuran slide widescreen 16:9
const W = 12192000
const H = 6858000

const emf = n =>
  Math.round(n * 914400)

const fill = color =>
  `<a:solidFill>
    <a:srgbClr val="${color}"/>
  </a:solidFill>`

const ph =
  '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'

function fail(message) {
  throw Object.assign(
    new Error(message),
    { status: 400 }
  )
}

function esc(s) {
  return String(s)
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

const clean = s =>
  s.replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim()

// Mengubah outline Markdown menjadi slide

export function parseSlides(text) {
  if (
    typeof text !== 'string' ||
    Buffer.byteLength(text) > 30000
  ) {
    fail(
      'Jawaban presentasi tidak valid atau terlalu panjang.'
    )
  }

  const lines = text
    .replace(
      /^\s*```(?:markdown|md)\s*\r?\n([\s\S]*?)\r?\n```\s*$/i,
      '$1'
    )
    .split(/\r?\n/)

  const slides = []
  let current = null

  for (const raw of lines) {
    const line = raw.trim()

    if (!line || line === '---')
      continue

    const h = line.match(
      /^#{1,3}\s+Slide\s+(\d+)\s*:\s*(.+)$/i
    )

    if (h) {
      if (current && !current.bullets.length)
        fail('Slide tidak boleh kosong.')

      const title = clean(h[2])

      if (
        +h[1] !== slides.length + 1 ||
        !title ||
        title.length > 75 ||
        slides.length >= 12
      ) {
        fail(
          'Nomor slide harus berurutan, maksimal 12 slide dan judul 75 karakter.'
        )
      }

      current = {
        title,
        bullets: []
      }

      slides.push(current)
      continue
    }

    const b = line.match(
      /^[-*]\s+(.+)$/
    )

    if (!current || !b) {
      fail(
        'Gunakan format # Slide 1: Judul, lalu bullet dengan tanda minus.'
      )
    }

    const content = clean(b[1])

    if (
      !content ||
      content.length > 110 ||
      current.bullets.length >= 5
    ) {
      fail(
        'Maksimal 5 bullet per slide, masing-masing 110 karakter.'
      )
    }

    current.bullets.push(content)
  }

  if (
    !slides.length ||
    slides.some(s => !s.bullets.length)
  ) {
    fail(
      'Tidak ada slide valid. Buat outline presentasi terlebih dahulu.'
    )
  }

  return slides
}

// Struktur dasar objek slide

const tree = content => `
  <p:spTree>

    <p:nvGrpSpPr>
      <p:cNvPr id="1" name=""/>
      <p:cNvGrpSpPr/>
      <p:nvPr/>
    </p:nvGrpSpPr>

    <p:grpSpPr>
      <a:xfrm>
        <a:off x="0" y="0"/>
        <a:ext cx="0" cy="0"/>
        <a:chOff x="0" y="0"/>
        <a:chExt cx="0" cy="0"/>
      </a:xfrm>
    </p:grpSpPr>

    ${content}

  </p:spTree>
`

// Membuat shape atau kotak teks editable

function shape(id, x, y, w, h, opts = {}) {
  const {
    text = null,
    color = '17253A',
    bg = null,
    size = 23,
    bold = false,
    geometry = 'rect',
    align = 'l'
  } = opts

  const body = text === null
    ? ''
    : `
      <p:txBody>

        <a:bodyPr
          wrap="square"
          lIns="0"
          tIns="0"
          rIns="0"
          bIns="0"
          anchor="ctr">

          <a:normAutofit/>

        </a:bodyPr>

        <a:lstStyle/>

        <a:p>
          <a:pPr algn="${align}">
            <a:buNone/>
          </a:pPr>

          <a:r>

            <a:rPr
              lang="id-ID"
              sz="${size * 100}"
              b="${bold ? 1 : 0}">

              ${fill(color)}

              <a:latin typeface="Arial"/>

            </a:rPr>

            <a:t>${esc(text)}</a:t>

          </a:r>

          <a:endParaRPr
            lang="id-ID"
            sz="${size * 100}"/>

        </a:p>

      </p:txBody>
    `

  return `
    <p:sp>

      <p:nvSpPr>
        <p:cNvPr id="${id}" name="XIA ${id}"/>
        <p:cNvSpPr${text === null ? '' : ' txBox="1"'}/>
        <p:nvPr/>
      </p:nvSpPr>

      <p:spPr>

        <a:xfrm>
          <a:off
            x="${emf(x)}"
            y="${emf(y)}"/>

          <a:ext
            cx="${emf(w)}"
            cy="${emf(h)}"/>
        </a:xfrm>

        <a:prstGeom prst="${geometry}">
          <a:avLst/>
        </a:prstGeom>

        ${bg ? fill(bg) : '<a:noFill/>'}

        <a:ln><a:noFill/></a:ln>

      </p:spPr>

      ${body}

    </p:sp>
  `
}

const colorMap = `
  <p:clrMap
    bg1="lt1"
    tx1="dk1"
    bg2="lt2"
    tx2="dk2"
    accent1="accent1"
    accent2="accent2"
    accent3="accent3"
    accent4="accent4"
    accent5="accent5"
    accent6="accent6"
    hlink="hlink"
    folHlink="folHlink"/>
`

const mapOverride =
  '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>'

// Desain slide

function slideXml(item, i, count) {
  const first = i === 0

  const bg = first
    ? '14203A'
    : 'F4F7FC'

  const ink = first
    ? 'FFFFFF'
    : '17253A'

  const muted = first
    ? 'C5D4EC'
    : '607086'

  const accent = first
    ? '13C8DF'
    : '5548C8'

  let id = 2

  // Garis aksen
  let content = shape(
    id++, 0, 0, 0.18, 7.5,
    { bg: accent }
  )

  // Judul
  content += shape(
    id++, 0.75, 0.65, 11.8, 1.22,
    {
      text: item.title,
      color: ink,
      size: item.title.length > 50
        ? 29
        : 35,
      bold: true
    }
  )

  // Isi slide
  item.bullets.forEach((text, j) => {
    const y = 2.05 + j * 0.88

    content += shape(
      id++, 0.85, y + 0.31, 0.14, 0.14,
      {
        bg: accent,
        geometry: 'ellipse'
      }
    )

    content += shape(
      id++, 1.18, y, 11.15, 0.78,
      {
        text,
        color: ink,
        size: text.length > 85
          ? 20
          : 23
      }
    )
  })

  // Footer
  content += shape(
    id++, 0.75, 7.03, 4, 0.23,
    {
      text: 'XIA Agent',
      size: 11,
      color: muted
    }
  )

  // Nomor slide
  content += shape(
    id++, 11.4, 7.03, 1.1, 0.23,
    {
      text: (i + 1) + ' / ' + count,
      size: 11,
      color: muted,
      align: 'r'
    }
  )

  return `
    <p:sld ${N}>

      <p:cSld>

        <p:bg>
          <p:bgPr>
            ${fill(bg)}
            <a:effectLst/>
          </p:bgPr>
        </p:bg>

        ${tree(content)}

      </p:cSld>

      ${mapOverride}

    </p:sld>
  `
}

// Tema presentasi

function theme() {
  const colors = {
    dk1: '17253A',
    lt1: 'FFFFFF',
    dk2: '14203A',
    lt2: 'F4F7FC',
    accent1: '5548C8',
    accent2: '13C8DF',
    accent3: '087E91',
    accent4: '607086',
    accent5: '93612B',
    accent6: '16855C',
    hlink: '2864BD',
    folHlink: '5548C8'
  }

  const fonts = tag => `
    <a:${tag}>
      <a:latin typeface="Arial"/>
      <a:ea typeface=""/>
      <a:cs typeface=""/>
    </a:${tag}>
  `

  return `
    <a:theme
      xmlns:a="${A}"
      name="XIA Agent">

      <a:themeElements>

        <a:clrScheme name="XIA">

          ${Object.entries(colors)
            .map(([k, v]) => `
              <a:${k}>
                <a:srgbClr val="${v}"/>
              </a:${k}>
            `)
            .join('')}

        </a:clrScheme>

        <a:fontScheme name="Arial">

          ${fonts('majorFont')}
          ${fonts('minorFont')}

        </a:fontScheme>

        <a:fmtScheme name="XIA">

          <a:fillStyleLst>
            ${ph.repeat(3)}
          </a:fillStyleLst>

          <a:lnStyleLst>

            ${[6350, 12700, 19050]
              .map(w => `
                <a:ln w="${w}">
                  ${ph}
                  <a:prstDash val="solid"/>
                </a:ln>
              `)
              .join('')}

          </a:lnStyleLst>

          <a:effectStyleLst>
            ${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}
          </a:effectStyleLst>

          <a:bgFillStyleLst>
            ${ph.repeat(3)}
          </a:bgFillStyleLst>

        </a:fmtScheme>

      </a:themeElements>

    </a:theme>
  `
}

// Generator file PPTX

export async function makePowerPoint(text) {
  const slides = parseSlides(text)
  const zip = new JSZip()

  const put = (name, body) =>
    zip.file(name, X + body)

  const rels = (name, items) =>
    put(
      name,
      `
        <Relationships xmlns="${PKG}">

          ${items.map(([id, type, target]) => `
            <Relationship
              Id="${id}"
              Type="${R}/${type}"
              Target="${target}"/>
          `).join('')}

        </Relationships>
      `
    )

  const mime =
    'application/vnd.openxmlformats-officedocument.presentationml.'

  const types = [
    [
      '/ppt/presentation.xml',
      mime + 'presentation.main+xml'
    ],
    [
      '/ppt/slideMasters/slideMaster1.xml',
      mime + 'slideMaster+xml'
    ],
    [
      '/ppt/slideLayouts/slideLayout1.xml',
      mime + 'slideLayout+xml'
    ],
    [
      '/ppt/theme/theme1.xml',
      'application/vnd.openxmlformats-officedocument.theme+xml'
    ],
    ...slides.map((_, i) => [
      '/ppt/slides/slide' + (i + 1) + '.xml',
      mime + 'slide+xml'
    ])
  ]

  put(
    '[Content_Types].xml',
    `
      <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">

        <Default
          Extension="rels"
          ContentType="application/vnd.openxmlformats-package.relationships+xml"/>

        <Default
          Extension="xml"
          ContentType="application/xml"/>

        ${types.map(([name, type]) => `
          <Override
            PartName="${name}"
            ContentType="${type}"/>
        `).join('')}

      </Types>
    `
  )

  rels(
    '_rels/.rels',
    [
      [
        'rId1',
        'officeDocument',
        'ppt/presentation.xml'
      ]
    ]
  )

  // Informasi presentasi

  put(
    'ppt/presentation.xml',
    `
      <p:presentation ${N}>

        <p:sldMasterIdLst>

          <p:sldMasterId
            id="2147483648"
            r:id="rId1"/>

        </p:sldMasterIdLst>

        <p:sldIdLst>

          ${slides.map((_, i) => `
            <p:sldId
              id="${256 + i}"
              r:id="rId${i + 2}"/>
          `).join('')}

        </p:sldIdLst>

        <p:sldSz cx="${W}" cy="${H}"/>

        <p:notesSz
          cx="6858000"
          cy="9144000"/>

      </p:presentation>
    `
  )

  rels(
    'ppt/_rels/presentation.xml.rels',
    [
      [
        'rId1',
        'slideMaster',
        'slideMasters/slideMaster1.xml'
      ],
      ...slides.map((_, i) => [
        'rId' + (i + 2),
        'slide',
        'slides/slide' + (i + 1) + '.xml'
      ])
    ]
  )

  // Slide Master

  put(
    'ppt/slideMasters/slideMaster1.xml',
    `
      <p:sldMaster ${N}>

        <p:cSld>
          ${tree('')}
        </p:cSld>

        ${colorMap}

        <p:sldLayoutIdLst>

          <p:sldLayoutId
            id="2147483649"
            r:id="rId1"/>

        </p:sldLayoutIdLst>

        <p:txStyles>
          <p:titleStyle/>
          <p:bodyStyle/>
          <p:otherStyle/>
        </p:txStyles>

      </p:sldMaster>
    `
  )

  rels(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    [
      [
        'rId1',
        'slideLayout',
        '../slideLayouts/slideLayout1.xml'
      ],
      [
        'rId2',
        'theme',
        '../theme/theme1.xml'
      ]
    ]
  )

  // Slide Layout

  put(
    'ppt/slideLayouts/slideLayout1.xml',
    `
      <p:sldLayout
        ${N}
        type="blank"
        preserve="1">

        <p:cSld name="Blank">
          ${tree('')}
        </p:cSld>

        ${mapOverride}

      </p:sldLayout>
    `
  )

  rels(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    [
      [
        'rId1',
        'slideMaster',
        '../slideMasters/slideMaster1.xml'
      ]
    ]
  )

  put(
    'ppt/theme/theme1.xml',
    theme()
  )

  // Membuat masing-masing slide

  slides.forEach((item, i) => {
    const num = i + 1

    put(
      'ppt/slides/slide' + num + '.xml',
      slideXml(item, i, slides.length)
    )

    rels(
      'ppt/slides/_rels/slide' + num + '.xml.rels',
      [
        [
          'rId1',
          'slideLayout',
          '../slideLayouts/slideLayout1.xml'
        ]
      ]
    )
  })

  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE'
  })
}