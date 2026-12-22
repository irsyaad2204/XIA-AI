import { getApps, initializeApp } from 'firebase/app'
import {
  initializeAuth,
  inMemoryPersistence,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth'

let auth
export async function login(config, email, password) {
  if (!config?.projectId || !config?.apiKey || !config?.appId)
    throw Error('Konfigurasi Firebase belum lengkap.')
  if (
    !auth ||
    auth.app.options.appId !== config.appId ||
    auth.app.options.apiKey !== config.apiKey
  ) {
    const app = initializeApp(config, 'Nala' + getApps().length)
    auth = initializeAuth(app, { persistence: inMemoryPersistence })
  }
  return (await signInWithEmailAndPassword(auth, email.trim(), password)).user
}
export async function disconnect() {
  if (auth) await signOut(auth)
}
