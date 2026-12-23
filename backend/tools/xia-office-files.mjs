import {prepareWordRevision} from './xia-word-editor.mjs'
import {randomUUID as revisionUUID} from 'node:crypto'
import {readOfficeDocument} from './xia-office-reader.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'

const names = /^XIA-\d{13}-[0-9a-f]{8}\.(docx|xlsx|pptx)$/

const apps = {
  docx: 'WINWORD.EXE',
  xlsx: 'EXCEL.EXE',
  pptx: 'POWERPNT.EXE'
}

function fail(msg, status = 400) {
  throw Object.assign(Error(msg), { status })
}

export function createOfficeFiles(folder = '') {

  function root() {

    if (
      !folder ||
      !path.isAbsolute(folder) ||
      path.basename(path.resolve(folder)) !== 'xia-office-output'
    ) {
      fail('Folder Office tidak valid.', 403)
    }

    const r = path.resolve(folder)

    if (!fs.existsSync(r)) return null

    const st = fs.lstatSync(r)

    if (
      !st.isDirectory() ||
      st.isSymbolicLink() ||
      path.relative(r, fs.realpathSync(r)) !== ''
    ) {
      fail('Folder Office tidak diizinkan.', 403)
    }

    return r
  }

  function file(r, name) {

    if (
      typeof name !== 'string' ||
      !names.test(name)
    ) {
      fail('Nama dokumen tidak valid.')
    }

    const target = path.join(r, name)
    const st = fs.lstatSync(target)

    if (
      !st.isFile() ||
      st.isSymbolicLink() ||
      st.nlink !== 1 ||
      path.relative(target, fs.realpathSync(target)) !== ''
    ) {
      fail('Dokumen tidak diizinkan.', 403)
    }

    return { target, st }
  }

  function list() {

    const r = root()

    if (!r) return []

    const items = []

    const entries = fs.readdirSync(r, {
      withFileTypes: true
    })

    for (const entry of entries) {

      if (
        !entry.isFile() ||
        !names.test(entry.name)
      ) {
        continue
      }

      try {

        const { st } = file(r, entry.name)

        items.push({
          name: entry.name,
          ext: path.extname(entry.name).slice(1),
          size: st.size,
          modified: st.mtimeMs
        })

      } catch {}
    }

    return items
      .sort((a, b) => b.modified - a.modified)
      .slice(0, 100)
  }

  async function open(name) {

    if (process.platform !== 'win32') {
      fail('Hanya tersedia di Windows.', 403)
    }

    const r = root()

    if (!r) {
      fail('Folder Office belum tersedia.', 404)
    }

    let target

    try {
      target = file(r, name).target
    } catch (e) {

      if (e.code === 'ENOENT') {
        fail('Dokumen tidak ditemukan.', 404)
      }

      throw e
    }

    const ext = path.extname(target).slice(1)
    const exeName = apps[ext]

    if (!exeName) {
      fail('Format dokumen tidak didukung.')
    }

    const bases = [
      process.env.ProgramFiles,
      process.env['ProgramFiles(x86)'],
      process.env.ProgramW6432
    ].filter(p => p && path.isAbsolute(p))

    const candidates = bases.flatMap(p =>
      [
        'root/Office16',
        'Office16',
        'Office15'
      ].map(d =>
        path.join(
          p,
          'Microsoft Office',
          d,
          exeName
        )
      )
    )

    const exe = candidates.find(p => {
      try {
        return fs.statSync(p).isFile()
      } catch {
        return false
      }
    })

    if (!exe) {
      fail('Aplikasi Microsoft Office tidak ditemukan.', 404)
    }

    await new Promise((resolve, reject) => {

      const child = spawn(exe, [target], {
        shell: false,
        detached: true,
        stdio: 'ignore'
      })

      child.once('error', () => {
        reject(Error('Gagal membuka aplikasi Office.'))
      })

      child.once('spawn', () => {
        child.unref()
        resolve()
      })

    })
  }

  function readBytes(name){

    const r=root()

    if(!r)
      fail('Folder Office belum tersedia.',404)

    const {target,st}=file(r,name)

    if(st.size>2*1024*1024)
      fail('Dokumen melebihi 2 MB.')

    const fd=fs.openSync(target,'r')

    let bytes

    try{

      const buf=Buffer.alloc(2*1024*1024+1)
      let size=0

      while(size<buf.length){

        const n=fs.readSync(
          fd,
          buf,
          size,
          buf.length-size,
          null
        )

        if(!n)break

        size+=n
      }

      bytes=buf.subarray(0,size)

    }finally{

      fs.closeSync(fd)

    }

    return {bytes}
  }

  async function read(name){

    return readOfficeDocument(
      name,
      readBytes(name).bytes
    )

  }

  async function revision(name,oldText,newText){

    if(
      typeof name!=='string'||
      !name.endsWith('.docx')
    )

      fail('Revisi hanya mendukung dokumen Word.')

    return prepareWordRevision(

      readBytes(name).bytes,

      oldText,

      newText

    )

  }

  async function wordPreview(name,oldText,newText){

    const {before,after,fingerprint}=
      await revision(name,oldText,newText)

    return {before,after,fingerprint}

  }

  async function wordSave(name,oldText,newText,fingerprint){

    const plan=
      await revision(name,oldText,newText)

    if(
      typeof fingerprint!=='string'||
      fingerprint!==plan.fingerprint
    )

      fail('Dokumen atau teks berubah. Tinjau ulang.')

    const r=root()

    if(!r)

      fail('Folder Office belum tersedia.',404)

    const saved=

      'XIA-'+

      Date.now()+

      '-'+

      revisionUUID().slice(0,8)+

      '.docx'

    const dest=path.join(r,saved)

    const fd=fs.openSync(dest,'wx')

    try{

      fs.writeFileSync(fd,plan.output)

    }catch(e){

      try{

        fs.closeSync(fd)

      }finally{

        fs.rmSync(dest,{force:true})

      }

      throw e

    }

    fs.closeSync(fd)

    return {
      name:saved,
      ext:'docx'
    }

  }

  return {list,open,read,wordPreview,wordSave}
}