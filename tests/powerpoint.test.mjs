import test from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'

import {
  makePowerPoint,
  parseSlides
} from '../backend/tools/xia-powerpoint.mjs'

test(
  'PowerPoint menghasilkan slide yang dapat diedit',
  async () => {

    const text = [
      '# Slide 1: XIA Agent',
      '- Asisten pribadi AI',
      '',
      '# Slide 2: Fitur',
      '- Knowledge Base',
      '- Ekspor Office'
    ].join('\n')

    const bytes =
      await makePowerPoint(text)

    const zip =
      await JSZip.loadAsync(bytes)

    assert.ok(
      zip.file('ppt/slides/slide1.xml')
    )

    assert.ok(
      zip.file('ppt/slides/slide2.xml')
    )

    const xml = await zip
      .file('ppt/slides/slide2.xml')
      .async('string')

    assert.match(
      xml,
      /Knowledge Base/
    )
  }
)

test(
  'PowerPoint menolak format dan penomoran yang tidak valid',
  () => {

    assert.throws(() =>
      parseSlides('Jawaban biasa')
    )

    assert.throws(() =>
      parseSlides(
        '# Slide 2: Judul\n- Isi'
      )
    )

    assert.throws(() =>
      parseSlides(
        '# Slide 1: Judul'
      )
    )
  }
)