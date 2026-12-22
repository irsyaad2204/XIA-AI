// Direct FCM registration is only available in the Android build.
export const pushAvailable = false
export async function androidToken() {
  throw Error('Gunakan versi Android dengan Firebase.')
}
