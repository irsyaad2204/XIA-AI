import fs from 'node:fs'
import path from 'node:path'
import { randomUUID, createHash } from 'node:crypto'

const fail = message => {
  throw Object.assign(Error(message), { status: 400 })
}

const hash = s =>
  createHash('sha256').update(s).digest('hex')

const equal = (a, b) =>
  process.platform === 'win32'
    ? a.toLowerCase() === b.toLowerCase()
    : a === b

function validName(s) {
  return typeof s === 'string' &&
    /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}\.(txt|md|js|jsx|ts|tsx|py|css|html)$/i.test(s) &&
    !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(s) &&
    !/secret|credential|password|token|private|\.env/i.test(s)
}

export function parseWriteCall(raw) {
  try {
    if (
      typeof raw !== 'string' ||
      Buffer.byteLength(raw) > 6000
    ) return null

    const c = JSON.parse(
      raw.trim().replace(
        /^\x60\x60\x60(?:json)?\s*\n([\s\S]*?)\n\x60\x60\x60$/i,
        '$1'
      )
    )

    if (!c || !validName(c.path)) return null

    const str = x =>
      typeof x === 'string' &&
      Buffer.byteLength(x) <= 4000 &&
      !x.includes('\0')

    if (
      c.tool === 'create_file' &&
      str(c.content) &&
      Object.keys(c).every(k =>
        ['tool', 'path', 'content'].includes(k)
      )
    ) {
      return {
        tool: c.tool,
        path: c.path,
        content: c.content
      }
    }

    if (
      c.tool === 'replace_text' &&
      str(c.oldText) &&
      c.oldText &&
      str(c.newText) &&
      Object.keys(c).every(k =>
        ['tool', 'path', 'oldText', 'newText'].includes(k)
      )
    ) {
      return {
        tool: c.tool,
        path: c.path,
        oldText: c.oldText,
        newText: c.newText
      }
    }

  } catch {}

  return null
}

export function createWriter(folder = '') {
  let root = ''

  if (folder) {
    if (
      !path.isAbsolute(folder) ||
      path.basename(folder) !== 'xia-write-sandbox'
    ) {
      fail('XIA_WRITE_ROOT harus folder absolut bernama xia-write-sandbox.')
    }

    root = fs.realpathSync(folder)

    if (
      !equal(root, path.resolve(folder)) ||
      !fs.statSync(root).isDirectory()
    ) {
      fail('Folder tulis harus direktori asli, bukan symlink/junction.')
    }
  }

  const pending = new Map()
  let recent = null

  function target(name) {
    if (
      !root ||
      !validName(name) ||
      !equal(fs.realpathSync(root), root)
    ) {
      fail('Folder tulis atau nama file tidak valid.')
    }

    return path.join(root, name)
  }

  function read(name) {
    const file = target(name)
    let st

    try {
      st = fs.lstatSync(file)
    } catch (e) {
      if (e.code === 'ENOENT') return null
      throw e
    }

    if (
      !st.isFile() ||
      st.isSymbolicLink() ||
      st.nlink !== 1 ||
      st.size > 4000 ||
      !equal(fs.realpathSync(file), file)
    ) {
      fail('File bukan teks biasa atau melebihi 4 KB.')
    }

    const fd = fs.openSync(
      file,
      fs.constants.O_RDONLY |
      (fs.constants.O_NOFOLLOW || 0)
    )

    try {
      const opened = fs.fstatSync(fd)

      if (
        !opened.isFile() ||
        opened.nlink !== 1 ||
        opened.size > 4000 ||
        opened.dev !== st.dev ||
        opened.ino !== st.ino
      ) {
        fail('File berubah saat dibuka.')
      }

      const b = fs.readFileSync(fd)

      const s = new TextDecoder('utf-8', {
        fatal: true,
        ignoreBOM: true
      }).decode(b)

      if (b.length > 4000 || s.includes('\0')) {
        fail('File bukan teks UTF-8.')
      }

      return s

    } finally {
      fs.closeSync(fd)
    }
  }

  function backup(id, before, name) {
    const dir = path.join(root, '.xia-backups')

    try {
      fs.mkdirSync(dir, { mode: 0o700 })
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
    }

    if (
      !fs.lstatSync(dir).isDirectory() ||
      !equal(fs.realpathSync(dir), dir)
    ) {
      fail('Folder backup tidak valid.')
    }

    fs.writeFileSync(
      path.join(dir, id + '-' + name + '.bak'),
      before,
      { flag: 'wx', mode: 0o600 }
    )
  }

  function put(name, before, after) {
    if (read(name) !== before) {
      fail('File berubah. Buat preview ulang.')
    }

    const file = target(name)

    if (before === null) {
      fs.writeFileSync(file, after, { flag: 'wx' })
      return
    }

    const temp = path.join(
      root,
      '.xia-temp-' + randomUUID()
    )

    try {
      fs.writeFileSync(temp, after, {
        flag: 'wx',
        mode: fs.statSync(file).mode & 0o777
      })

      if (read(name) !== before) {
        fail('File berubah. Buat preview ulang.')
      }

      fs.renameSync(temp, file)

    } finally {
      fs.rmSync(temp, { force: true })
    }
  }

  function preview(thread, turn, call) {
    const c = parseWriteCall(JSON.stringify(call))

    if (!c) fail('Rencana perubahan tidak valid.')

    const before = read(c.path)
    let after

    if (c.tool === 'create_file') {
      if (before !== null) {
        fail('File sudah ada. Gunakan replace_text.')
      }

      after = c.content

    } else {
      if (before === null) {
        fail('File tidak ditemukan.')
      }

      if (before.split(c.oldText).length !== 2) {
        fail('Teks lama harus cocok tepat satu kali.')
      }

      after = before.replace(
        c.oldText,
        () => c.newText
      )
    }

    if (
      before === after ||
      Buffer.byteLength(after) > 4000
    ) {
      fail('Tidak ada perubahan atau hasil melebihi 4 KB.')
    }

    const id = randomUUID()

    pending.set(thread, {
      id,
      turn,
      call: c,
      before,
      after,
      expires: Date.now() + 300000
    })

    return {
      id,
      turn,
      result: {
        write: true,
        call: {
          tool: c.tool,
          path: c.path
        },
        text:
          'SEBELUM:\n' +
          (before ?? '(file baru)') +
          '\n\nSESUDAH:\n' +
          after
      }
    }
  }

  function apply(thread, turn, id) {
    const p = pending.get(thread)

    if (
      !p ||
      p.id !== id ||
      p.turn !== turn ||
      p.expires < Date.now()
    ) {
      fail('Preview tidak valid/kedaluwarsa.')
    }

    if (read(p.call.path) !== p.before) {
      fail('File berubah. Buat preview ulang.')
    }

    if (p.before !== null) {
      backup(p.id, p.before, p.call.path)
    }

    put(p.call.path, p.before, p.after)

    recent = {
      id: p.id,
      path: p.call.path,
      before: p.before,
      afterHash: hash(p.after)
    }

    pending.delete(thread)
  }

  function undo(id) {
    if (!recent || recent.id !== id) {
      fail('Tidak ada perubahan yang bisa dibatalkan.')
    }

    const current = read(recent.path)

    if (
      current === null ||
      hash(current) !== recent.afterHash
    ) {
      fail('File sudah berubah. Pulihkan backup secara manual.')
    }

    if (recent.before === null) {
      fs.unlinkSync(target(recent.path))
    } else {
      put(recent.path, current, recent.before)
    }

    recent = null
  }

  return {
    enabled: !!root,
    preview,
    apply,
    undo,

    state: () => ({
      enabled: !!root,
      last: recent
        ? { id: recent.id, path: recent.path }
        : null
    })
  }
}