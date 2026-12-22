import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'

const fail = message => {
  throw Object.assign(Error(message), { status: 400 })
}

const same = (a, b) =>
  process.platform === 'win32'
    ? a.toLowerCase() === b.toLowerCase()
    : a === b

export function parseCheckCall(raw) {
  try {
    if (
      typeof raw !== 'string' ||
      Buffer.byteLength(raw) > 1000
    ) return null

    const c = JSON.parse(
      raw.trim().replace(
        /^\x60\x60\x60(?:json)?\s*\n([\s\S]*?)\n\x60\x60\x60$/i,
        '$1'
      )
    )

    if (
      !c ||
      c.tool !== 'check_js' ||
      Object.keys(c).some(k =>
        !['tool', 'path', 'mode'].includes(k)
      ) ||
      typeof c.path !== 'string' ||
      !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}\.js$/i.test(c.path) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(c.path) ||
      /secret|credential|password|token|private/i.test(c.path)
    ) {
      return null
    }

    const mode = c.mode ?? 'commonjs'

    if (!['commonjs', 'module'].includes(mode)) {
      return null
    }

    return {
      tool: 'check_js',
      path: c.path,
      mode
    }

  } catch {
    return null
  }
}

export function withTerminal(base, folder = '') {
  let root = ''

  if (folder) {
    if (
      !path.isAbsolute(folder) ||
      path.basename(folder) !== 'xia-write-sandbox'
    ) {
      fail('Folder terminal tidak valid.')
    }

    root = fs.realpathSync(folder)

    if (
      !same(root, path.resolve(folder)) ||
      !fs.statSync(root).isDirectory()
    ) {
      fail('Folder terminal bukan direktori asli.')
    }
  }

  const checks = new Map()

  function check(call) {
    const c = parseCheckCall(JSON.stringify(call))

    if (
      !c ||
      !root ||
      !same(root, fs.realpathSync(root))
    ) {
      fail('Cek sintaks tidak diizinkan.')
    }

    const file = path.join(root, c.path)

    const st = fs.lstatSync(file, {
      throwIfNoEntry: false
    })

    if (
      !st ||
      !st.isFile() ||
      st.isSymbolicLink() ||
      st.nlink !== 1 ||
      st.size > 4000 ||
      !same(fs.realpathSync(file), file)
    ) {
      fail('File JS tidak tersedia atau tidak diizinkan.')
    }

    const fd = fs.openSync(
      file,
      fs.constants.O_RDONLY |
      (fs.constants.O_NOFOLLOW || 0)
    )

    let input

    try {
      const opened = fs.fstatSync(fd)

      if (
        !opened.isFile() ||
        opened.nlink !== 1 ||
        opened.size > 4000 ||
        opened.dev !== st.dev ||
        opened.ino !== st.ino ||
        !same(fs.realpathSync(file), file)
      ) {
        fail('File berubah saat dibuka.')
      }

      const buffer = Buffer.alloc(4001)

      const n = fs.readSync(
        fd,
        buffer,
        0,
        buffer.length,
        0
      )

      input = buffer.subarray(0, n)

    } finally {
      fs.closeSync(fd)
    }

    if (input.length > 4000 || input.includes(0)) {
      fail('File tidak valid.')
    }

    // Hanya pemeriksaan sintaks.
    // Tidak menjalankan isi JavaScript.
    // Tidak meneruskan API key atau NODE_OPTIONS.

    const env = {}

    for (const key of ['SystemRoot', 'WINDIR']) {
      if (process.env[key]) {
        env[key] = process.env[key]
      }
    }

    const result = spawnSync(
      process.execPath,
      ['--check', '--input-type=' + c.mode],
      {
        input,
        cwd: root,
        env,
        shell: false,
        windowsHide: true,
        timeout: 5000,
        maxBuffer: 8192,
        encoding: 'utf8'
      }
    )

    if (result.error) {
      fail('Pemeriksaan sintaks gagal atau melebihi batas waktu.')
    }

    if (result.status !== 0 && result.status !== 1) {
      fail('Proses pemeriksaan terhenti.')
    }

    const output = (
      result.stderr ||
      result.stdout ||
      ''
    ).trim()

    const text =
      'Perintah: node --check (stdin)\n' +
      'File: ' + c.path +
      '\nMode: ' + c.mode +
      '\nExit code: ' + result.status +
      '\n' +
      (
        result.status === 0
          ? 'Sintaks valid.'
          : 'Sintaks tidak valid.\n' +
            output.slice(0, 1800)
      ) +
      '\nKode tidak dieksekusi.'

    return {
      call: c,
      text
    }
  }

  return {
    ...base,

    preview(thread, turn, call) {
      checks.delete(thread)

      if (call.tool !== 'check_js') {
        return base.preview(thread, turn, call)
      }

      base.clear(thread)

      const result = check(call)

      const item = {
        id: randomUUID(),
        turn,
        result,
        expires: Date.now() + 300000
      }

      checks.set(thread, item)

      return {
        id: item.id,
        turn,
        result
      }
    },

    get(thread, turn, id) {
      const item = checks.get(thread)

      if (!item) {
        return base.get(thread, turn, id)
      }

      if (
        item.id !== id ||
        item.turn !== turn ||
        item.expires < Date.now()
      ) {
        fail('Preview terminal tidak valid atau kedaluwarsa.')
      }

      return item.result
    },

    clear(thread) {
      checks.delete(thread)
      base.clear(thread)
    }
  }
}