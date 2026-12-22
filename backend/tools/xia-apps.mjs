import { statSync, realpathSync } from 'node:fs'
import { win32 as path } from 'node:path'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'

const TTL = 60000

function catalog(env) {
  const files = [
    env.ProgramFiles,
    env['ProgramFiles(x86)']
  ]

  const office = exe => files.flatMap(root => [
    [root, 'Microsoft Office', 'root', 'Office16', exe],
    [root, 'Microsoft Office', 'Office16', exe]
  ])

  return [
    ['vscode', 'Visual Studio Code', [
      [env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe'],
      ...files.map(root => [
        root, 'Microsoft VS Code', 'Code.exe'
      ])
    ]],

    ['word', 'Microsoft Word', office('WINWORD.EXE')],

    ['excel', 'Microsoft Excel', office('EXCEL.EXE')],

    ['powerpoint', 'Microsoft PowerPoint', office('POWERPNT.EXE')],

    ['notepad', 'Notepad', [
      [env.SystemRoot, 'System32', 'notepad.exe']
    ]],

    ['explorer', 'File Explorer', [
      [env.SystemRoot, 'explorer.exe']
    ]]
  ]
}

function resolveExe(candidate) {
  try {
    const real = realpathSync(candidate)

    return statSync(real).isFile()
      ? real
      : null
  } catch {
    return null
  }
}

function resolveWorkspace(folder, env, kind) {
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

  function startExe(exe, folder = null) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, folder ? [folder] : [], {
      shell: false,
      detached: true,
      stdio: 'ignore',
      cwd: path.dirname(exe)
    })

    child.once('error', reject)

    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}

function bad(message, status = 400) {
  throw Object.assign(
    new Error(message),
    { status }
  )
}

export function createAppManager({
    projectRoot = "",
    sandboxRoot = "",
    resolveFolder = resolveWorkspace,
  db,
  enabled = false,
  platform = process.platform,
  env = process.env,
  now = Date.now,
  locate = resolveExe,
  launch = startExe
}) {
  const allowed = enabled && platform === 'win32'
  const apps = catalog(env)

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
  }

  let pending = null
  let opening = false

  db.exec(`
    CREATE TABLE IF NOT EXISTS xia_app_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      app TEXT NOT NULL,
      created INTEGER NOT NULL,
      outcome TEXT NOT NULL
    )
  `)

  function find(app) {
    if (app[3] && !workspace(app))
      return null
    for (const [root, ...parts] of app[2]) {
      if (
        typeof root !== 'string' ||
        !/^[a-z]:[\\/]/i.test(root)
      ) continue

      const exe = locate(
        path.join(root, ...parts)
      )

      if (
        typeof exe === 'string' &&
        /^[a-z]:[\\/]/i.test(exe) &&
        path.extname(exe).toLowerCase() === '.exe'
      ) return exe
    }

    return null
  }

  function state() {
    return {
      enabled: allowed,

      apps: apps.map(app => ({
        id: app[0],
        name: app[1],
        available: allowed && !!find(app)
      })),

      history: allowed
        ? db.prepare(`
            SELECT app, created, outcome
            FROM xia_app_history
            ORDER BY id DESC
            LIMIT 10
          `).all()
        : []
    }
  }

  function preview(id) {
    if (!allowed)
      bad('Aplikasi desktop tidak diaktifkan.', 403)

    const app = apps.find(a => a[0] === id)

    if (!app)
      bad('Aplikasi tidak diizinkan.', 403)

    const exe = find(app)

    if (!exe)
      bad('Aplikasi belum terdeteksi.', 404)

    pending = {
      id: randomUUID(),
      app: id,
      name: app[1],
      exe, folder: workspace(app), expires: now() + TTL
    }

    return { ...pending }
  }

  async function open(data) {
    if (!allowed || data.approved !== true)
      bad('Persetujuan membuka aplikasi diperlukan.', 403)

    if (opening)
      bad('Permintaan lain sedang diproses.', 409)

    if (
      !pending ||
      pending.id !== data.previewId ||
      pending.app !== data.app ||
      now() >= pending.expires
    ) {
      bad('Pratinjau sudah tidak berlaku. Tinjau ulang.', 409)
    }

    const p = pending

    // Persetujuan hanya bisa digunakan satu kali
    pending = null

    const app = apps.find(a => a[0] === p.app)

    if (
    !app ||
    find(app) !== p.exe ||
    workspace(app) !== p.folder
  )
      bad('Lokasi aplikasi berubah. Tinjau ulang.', 409)

    opening = true

    try {
      const row = db.prepare(`
        INSERT INTO xia_app_history(
          app, created, outcome
        )
        VALUES (?, ?, 'pending')
      `).run(
        p.name,
        now()
      ).lastInsertRowid

      db.prepare(`
        DELETE FROM xia_app_history
        WHERE id NOT IN (
          SELECT id
          FROM xia_app_history
          ORDER BY id DESC
          LIMIT 100
        )
      `).run()

      try {
        await launch(p.exe, p.folder)
      } catch {
        db.prepare(`
          UPDATE xia_app_history
          SET outcome='failed'
          WHERE id=?
        `).run(row)

        bad('Windows gagal memulai aplikasi.', 500)
      }

      db.prepare(`
        UPDATE xia_app_history
        SET outcome='started'
        WHERE id=?
      `).run(row)

    } finally {
      opening = false
    }
  }

  return {
    state,
    preview,
    open
  }
}