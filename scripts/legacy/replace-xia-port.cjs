const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync } = require('node:child_process')

const file = path.resolve('server.mjs')
const src = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')

const marker = "\nif (\n  process.argv[1] &&\n  resolve(process.argv[1]) === fileURLToPath(import.meta.url)\n) {"

const index = src.lastIndexOf(marker)

if (
  index >= 0 &&
  src.slice(index).includes(
    'const port = Number(process.env.XIA_PORT ?? 4322)'
  ) &&
  src.slice(index).includes(
    'app.server.listen(port, host, () => {'
  )
) {
  console.log('Port XIA AI sudah dapat dikonfigurasi.')
  process.exit(0)
}

if (
  index < 0 ||
  src.split(marker).length !== 2 ||
  !src.slice(index).includes(
    "app.server.listen(4321, lan ? '0.0.0.0' : '127.0.0.1', () => {"
  ) ||
  !src.slice(index).includes(
    "projectRoot: lan?'':(process.env.XIA_PROJECT_ROOT||'')"
  )
) {
  throw Error('Bagian startup berbeda. File tidak diubah.')
}

const startup = String.raw`
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const folder = resolve(homedir(), '.nala-local')
  const model = process.env.NALA_MODEL || 'qwen3:4b-instruct'
  const lan = process.argv.includes('--lan')
  const port = Number(process.env.XIA_PORT ?? 4322)
  const host = lan ? '0.0.0.0' : '127.0.0.1'

  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error('XIA_PORT harus berupa nomor port 1 sampai 65535.')

  await mkdir(folder, { recursive: true, mode: 0o700 })

  const firebase = await configuredAuth(process.env, lan)

  let plus

  if (process.argv.includes('--plus')) {
    const { login } = await import('./Nala-Plus.mjs')
    plus = await login(folder)
    cloudModels.openai = {
      name: plus.name,
      input: 0,
      output: 0
    }
  }

  const app = createAgent({
    transport: plus ? (url, opts) =>
      url === 'https://api.anthropic.com/v1/messages'
        ? fetch(url, opts) : plus.transport(url, opts)
      : undefined,
    firebase,
    path: resolve(folder, 'tasks.sqlite'),
    model,
    keys: {
      openai: plus ? 'chatgpt-plan' : process.env.OPENAI_API_KEY,
      gemini: process.env.GEMINI_API_KEY,
      claude: process.env.ANTHROPIC_API_KEY,
    },
    projectRoot: lan ? '' : (process.env.XIA_PROJECT_ROOT || ''),
    limit: Number(process.env.NALA_API_LIMIT_IDR ?? 80000),
  })

  app.server.once('error', (error) => {
    if (error.code === 'EADDRINUSE' || error.code === 'EACCES') {
      console.error(
        'Port ' + port + ' tidak dapat digunakan (' + error.code + ').'
      )
      console.error('Pilih port lain melalui XIA_PORT di .env.')
    } else {
      console.error(
        'Server gagal dijalankan:',
        error.code || error.message
      )
    }

    try { app.close() } catch {}

    process.exitCode = 1
  })

  app.server.listen(port, host, () => {
    const url = 'http://127.0.0.1:' + port + '/'

    console.log('\nXIA AI · Server aktif')
    console.log('Model lokal: ' + model)
    console.log('Port: ' + port)

    if (firebase) {
      console.log('Firebase: aktif')
      console.log('Dashboard: ' + url)
    } else {
      console.log('Dashboard: ' + url + '#' + app.token)
      console.log('Kode akses HP: ' + app.token)
    }

    if (lan) {
      console.log(
        'Mode LAN aktif melalui HTTP. Gunakan hanya untuk uji di Wi-Fi privat.'
      )

      for (const n of Object.values(networkInterfaces()).flat())
        if (n.family === 'IPv4' && !n.internal)
          console.log(
            'Alamat HP: http://' + n.address + ':' + port
          )
    }

    console.log('Tekan Ctrl+C untuk berhenti.\n')

    app.check()
    setInterval(app.check, 12000)
    setInterval(app.tick, 900)
  })
}
`

const backup = path.join(
  os.homedir(),
  '.nala-local',
  'server-before-port-' + Date.now() + '.mjs'
)

const tempDir = fs.mkdtempSync(
  path.join(os.tmpdir(), 'xia-port-check-')
)

const temp = path.join(tempDir, 'server.mjs')

try {
  fs.writeFileSync(
    temp,
    src.slice(0, index) + startup,
    { flag: 'wx' }
  )

  execFileSync(
    process.execPath,
    ['--check', temp],
    { stdio: 'inherit' }
  )

  fs.mkdirSync(path.dirname(backup), { recursive: true })

  fs.copyFileSync(
    file,
    backup,
    fs.constants.COPYFILE_EXCL
  )

  try {
    fs.copyFileSync(temp, file)
  } catch (e) {
    fs.copyFileSync(backup, file)
    throw e
  }

  console.log('Server berhasil diperbarui. Default port 4322.')
  console.log('Cadangan:', backup)

} finally {
  fs.rmSync(tempDir, {
    recursive: true,
    force: true
  })
}