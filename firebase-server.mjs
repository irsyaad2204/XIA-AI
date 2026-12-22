// Server only. No admin credentials in the Expo bundle or web configuration.
export async function configuredAuth(env = process.env, lan = false) {
  const mode = env.NALA_AUTH ?? 'local'
  if (mode === 'local') return null
  if (mode !== 'firebase') throw Error('NALA_AUTH harus local atau firebase.')
  if (lan)
    throw Error(
      'Mode Firebase memerlukan localhost atau proksi HTTPS. Hapus --lan.',
    )
  for (const key of [
    'FIREBASE_PROJECT_ID',
    'FIREBASE_WEB_API_KEY',
    'FIREBASE_WEB_APP_ID',
    'NALA_OWNER_UID',
  ]) {
    if (!env[key]?.trim()) throw Error('Konfigurasi belum lengkap. Isi ' + key)
  }
  const projectId = env.FIREBASE_PROJECT_ID.trim(),
    uid = env.NALA_OWNER_UID.trim()
  const config = {
    projectId,
    apiKey: env.FIREBASE_WEB_API_KEY.trim(),
    appId: env.FIREBASE_WEB_APP_ID.trim(),
  }
  const { initializeApp, applicationDefault } =
    await import('firebase-admin/app')
  const { getAuth } = await import('firebase-admin/auth')
  const { getMessaging } = await import('firebase-admin/messaging')
  const app = initializeApp({ projectId, credential: applicationDefault() })
  const auth = getAuth(app)
  const owner = await auth.getUser(uid).catch(() => {
    throw Error(
      'Periksa kredensial Admin, izin membaca pengguna, koneksi, project ID dan UID.',
    )
  })
  if (owner.disabled) throw Error('Akun pemilik dinonaktifkan.')
  const messaging = getMessaging(app)
  return {
    config,
    uid,
    verify: (token) => auth.verifyIdToken(token, true),
    send: (message) => messaging.send(message),
  }
}
export function createIdentity(db, firebase, localToken, now) {
  const info = firebase
    ? { mode: 'firebase', config: firebase.config }
    : { mode: 'local' }
  if (!firebase)
    return {
      info,
      accept: async (header) => header === 'Bearer ' + localToken,
      state: () => ({ enabled: false, registered: false }),
      notify: async () => {},
    }
  const owner = firebase.config.projectId + '/' + firebase.uid
  db.exec(
    'CREATE TABLE IF NOT EXISTS android_push(owner TEXT PRIMARY KEY, token TEXT NOT NULL)',
  )
  const device = () =>
    db.prepare('SELECT token FROM android_push WHERE owner=?').get(owner)?.token
  const remove = (token) =>
    db
      .prepare('DELETE FROM android_push WHERE owner=? AND token=?')
      .run(owner, token)
  let last = '',
    until = 0
  async function accept(header) {
    if (!header?.startsWith('Bearer ')) return false
    const token = header.slice(7)
    if (!token || token.length > 8192) return false
    if (token === last && now() < until) return true
    try {
      const decoded = await firebase.verify(token)
      if (
        decoded.uid !== firebase.uid ||
        !Number.isFinite(decoded.exp) ||
        decoded.exp * 1000 <= now()
      )
        return false
      last = token
      until = Math.min(decoded.exp * 1000, now() + 30000)
      return true
    } catch {
      return false
    }
  }
  async function notify(test = false) {
    const token = device()
    if (!token) return false
    try {
      // Only generic text. Never send task contents, task IDs, or AI output.
      await firebase.send({
        token,
        notification: {
          title: 'XIA Agent',
          body: test
            ? 'Notifikasi XIA Agent terhubung.'
            : 'Ada draf baru di Tinjauan.',
        },
        android: { ttl: 3600000, notification: { channelId: 'nala-review' } },
      })
      return true
    } catch (error) {
      if (
        [
          'messaging/registration-token-not-registered',
          'messaging/invalid-registration-token',
        ].includes(error?.code)
      )
        remove(token)
      return false
    }
  }
  async function change({ action, deviceToken }) {
    if (action === 'push-on') {
      if (
        typeof deviceToken !== 'string' ||
        !/^[A-Za-z0-9_:.-]{30,4096}$/.test(deviceToken)
      )
        throw Object.assign(Error('Token Android tidak valid.'), {
          status: 400,
        })
      db.prepare(
        'INSERT OR REPLACE INTO android_push(owner,token) VALUES(?,?)',
      ).run(owner, deviceToken)
    } else if (action === 'push-off') {
      db.prepare('DELETE FROM android_push WHERE owner=?').run(owner)
    } else if (action === 'push-test') {
      if (!(await notify(true)))
        throw Object.assign(
          Error(
            'FCM belum menerima pesan. Periksa token HP dan izin pengiriman.',
          ),
          { status: 502 },
        )
    } else throw Object.assign(Error('Tindakan tidak valid.'), { status: 400 })
  }
  return {
    info,
    accept,
    change,
    notify,
    state: () => ({ enabled: true, registered: Boolean(device()) }),
  }
}
