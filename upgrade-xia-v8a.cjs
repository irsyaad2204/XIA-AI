
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { execFileSync } =
  require('node:child_process')

const file = 'server.mjs'

let server = fs
  .readFileSync(file, 'utf8')
  .replace(/\r\n/g, '\n')

function patch(a, b) {
  if (server.split(a).length !== 2) {
    throw Error(
      'Versi berbeda. File tidak diubah: ' +
      a.slice(0, 100)
    )
  }

  server = server.replace(a, () => b)
}

// Periksa versi

if (server.includes(
  'class Retry503 extends PublicError'
)) {
  throw Error('Retry 503 sudah terpasang.')
}

if (!server.includes(
  'const activeProviders = new Set()'
)) {
  throw Error('Pasang V7 terlebih dahulu.')
}

// Error khusus Gemini 503

patch(
  'class PublicError extends Error {}',
  `class PublicError extends Error {}

class Retry503 extends PublicError {}`
)

// Deteksi HTTP 503 dari Gemini

patch(
  '  if (!res.ok) {\n    const tip =',
  `  if (!res.ok) {
    if(g && res.status===503)
      throw new Retry503(
        'Gemini HTTP 503. Layanan sementara tidak tersedia.'
      )
    const tip =`
)

// Migrasi database SQLite

patch(
  `  if(!cols.includes('message')) db.exec("ALTER TABLE tasks ADD COLUMN message TEXT")`,
  `  if(!cols.includes('message')) db.exec("ALTER TABLE tasks ADD COLUMN message TEXT")

  if(!cols.includes('retryCount'))
    db.exec("ALTER TABLE tasks ADD COLUMN retryCount INTEGER NOT NULL DEFAULT 0")`
)

// Bersihkan error ketika berhasil

patch(
  `      db.prepare("UPDATE tasks SET status='review',answer=? WHERE id=?").run(`,
  `      db.prepare("UPDATE tasks SET status='review',error='',answer=? WHERE id=?").run(`
)

// Automatic retry dan exponential backoff

patch(
  '    } catch (e) {\n      const msg =\n        e instanceof PublicError',

  `    } catch (e) {

      if(e instanceof Retry503 && task.retryCount<2){

        const count = task.retryCount + 1

        const delay =
          (count===1 ? 15000 : 45000) +
          Math.floor(Math.random()*5000)

        db.prepare(
          "UPDATE tasks SET status='queued',runAt=?,retryCount=?,error=? WHERE id=? AND status='running'"
        ).run(
          now()+delay,
          count,
          'Gemini HTTP 503. Retry otomatis '+count+'/2 dijadwalkan.',
          task.id
        )

        return
      }

      const msg =
        e instanceof PublicError`
)

// Reset jumlah retry jika dicoba manual

patch(
  "UPDATE tasks SET status='queued',error='',runAt=?, provider=? WHERE id=?",

  "UPDATE tasks SET status='queued',error='',retryCount=0,runAt=?, provider=? WHERE id=?"
)

// Backup sebelum mengganti server

const backup = path.join(
  os.homedir(),
  '.nala-local',
  'v8a-upgrade-' + Date.now()
)

fs.mkdirSync(backup, {
  recursive: true
})

const temp = path.join(
  backup,
  'check.mjs'
)

fs.writeFileSync(temp, server)

// Validasi sintaks

execFileSync(
  process.execPath,
  ['--check', temp],
  { stdio: 'inherit' }
)

fs.copyFileSync(
  file,
  path.join(backup, file)
)

// Terapkan perubahan

try {

  fs.writeFileSync(file, server)

} catch(e) {

  fs.copyFileSync(
    path.join(backup, file),
    file
  )

  throw e
}

console.log('================================')
console.log('XIA AI V8A berhasil terpasang')
console.log('Automatic retry: Gemini HTTP 503')
console.log('Maksimal retry: 2 kali')
console.log('Backup:', backup)
console.log('================================')
