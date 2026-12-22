const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const { execFileSync } =
  require('node:child_process')

const files = [
  'xia-apps.mjs',
  'server.mjs',
  'XiaApps.js'
]

const read = f =>
  fs.readFileSync(f, 'utf8')
    .replace(/\r\n/g, '\n')

function patch(s, regex, replacement) {
  const matches = [
    ...s.matchAll(
      new RegExp(regex.source, 'g')
    )
  ]

  if (matches.length !== 1) {
    throw Error(
      'Versi berbeda; file belum diubah: ' +
      regex.source
    )
  }

  return s.replace(regex, replacement)
}

let [manager, server, ui] = files.map(read)

if (manager.includes('function resolveWorkspace(')) {
  throw Error('V9B sudah terpasang.')
}

// Validasi folder workspace

manager = patch(
  manager,
  /function startExe\(exe\) \{/,
  String.raw`function resolveWorkspace(folder, env, kind) {
    try {
      if (
        typeof folder !== 'string' ||
        !/^[a-z]:[\\/]/i.test(folder)
      ) return null

      const real = realpathSync(folder)

      if (
        !/^[a-z]:[\\/]/i.test(real) ||
        !statSync(real).isDirectory()
      ) return null

      const lower = real.toLowerCase()

      if (
        lower === path.parse(real).root.toLowerCase() ||
        lower === path.resolve(
          env.USERPROFILE ||
          path.parse(real).root
        ).toLowerCase() ||
        real.split(/[\\/]/).some(x =>
          ['.git', '.nala-local', 'node_modules']
            .includes(x.toLowerCase())
        )
      ) return null

      if (
        kind === 'sandbox' &&
        path.basename(real).toLowerCase() !==
          'xia-write-sandbox'
      ) return null

      return real
    } catch {
      return null
    }
  }

  function startExe(exe, folder = null) {`
)

// Membuka VS Code dengan folder yang dipilih

manager = patch(
  manager,
  /spawn\(exe,\s*\[\],\s*\{/,
  'spawn(exe, folder ? [folder] : [], {'
)

// Konfigurasi workspace

manager = patch(
  manager,
  /export function createAppManager\(\{/,
  `export function createAppManager({
    projectRoot = "",
    sandboxRoot = "",
    resolveFolder = resolveWorkspace,`
)

// Tambahkan pilihan proyek dan sandbox

manager = patch(
  manager,
  /const apps = catalog\(env\)/,
  `const apps = catalog(env)

  const vscode = apps.find(
    a => a[0] === 'vscode'
  )

  apps.push(
    [
      'vscode-project',
      'VS Code · Proyek',
      vscode[2],
      'project'
    ],
    [
      'vscode-sandbox',
      'VS Code · Sandbox',
      vscode[2],
      'sandbox'
    ]
  )

  function workspace(app) {
    if (!app[3]) return null

    const root = app[3] === 'project'
      ? projectRoot
      : sandboxRoot

    return resolveFolder(
      root,
      env,
      app[3]
    )
  }`
)

// Deteksi workspace

manager = patch(
  manager,
  /function find\(app\) \{/,
  `function find(app) {
    if (app[3] && !workspace(app))
      return null`
)

// Tambahkan folder ke preview

manager = patch(
  manager,
  /exe,\s*expires:\s*now\(\)\s*\+\s*TTL/,
  'exe, folder: workspace(app), expires: now() + TTL'
)

// Verifikasi folder sebelum membuka VS Code

manager = patch(
  manager,
  /if \(!app \|\| find\(app\) !== p\.exe\)/,
  `if (
    !app ||
    find(app) !== p.exe ||
    workspace(app) !== p.folder
  )`
)

manager = patch(
  manager,
  /await launch\(p\.exe\)/,
  'await launch(p.exe, p.folder)'
)

// Hubungkan dengan konfigurasi backend

server = patch(
  server,
  /createAppManager\(\{\s*db,\s*enabled:\s*desktopApps,\s*now\s*\}\)/,
  `createAppManager({
    db,
    enabled: desktopApps,
    now,
    projectRoot,
    sandboxRoot: writeRoot
  })`
)

// Tampilkan folder workspace pada preview

ui = patch(
  ui,
  /\{preview\.exe\}\s*<\/Text>/,
  `{preview.exe}</Text>

  {!!preview.folder && (
    <Text selectable style={s.subtitle}>
      Workspace: {preview.folder}
    </Text>
  )}`
)

// Backup

const backup = path.join(
  os.homedir(),
  '.nala-local',
  'v9b-upgrade-' + Date.now()
)

fs.mkdirSync(backup, {
  recursive: true
})

for (const f of files) {
  fs.copyFileSync(
    f,
    path.join(backup, f)
  )
}

// Validasi perubahan

const next = [
  manager,
  server,
  ui
]

for (let i = 0; i < 2; i++) {
  const check = path.join(
    backup,
    'check' + i + '.mjs'
  )

  fs.writeFileSync(check, next[i])

  execFileSync(
    process.execPath,
    ['--check', check],
    { stdio: 'inherit' }
  )
}

// Simpan file hasil upgrade

try {
  files.forEach((f, i) =>
    fs.writeFileSync(f, next[i])
  )
} catch (e) {
  files.forEach(f =>
    fs.copyFileSync(
      path.join(backup, f),
      f
    )
  )

  throw e
}

console.log(
  'V9B terpasang. Backup: ' + backup
)