import Constants from 'expo-constants'
import { isDevice } from 'expo-device'
export const pushAvailable = Boolean(
  isDevice &&
  Constants.executionEnvironment !== 'storeClient' &&
  Constants.expoConfig?.extra?.androidPush,
)
const notifications = pushAvailable ? require('expo-notifications') : null
notifications?.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})
export async function androidToken() {
  if (!notifications) throw Error('Gunakan versi Android dengan Firebase.')
  await notifications.setNotificationChannelAsync('nala-review', {
    name: 'Tinjauan XIA Agent',
    importance: notifications.AndroidImportance.DEFAULT,
  })
  const permission = await notifications.requestPermissionsAsync()
  if (!permission.granted) throw Error('Izin notifikasi belum diberikan.')
  const token = await notifications.getDevicePushTokenAsync()
  if (token.type !== 'android' || !token.data)
    throw Error('Token FCM tidak tersedia.')
  return token.data
}
