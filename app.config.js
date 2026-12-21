const fs = require('node:fs')
module.exports = ({ config }) => {
  const googleFile = './google-services.json'
  const enabled = fs.existsSync(googleFile)
  if (enabled) {
    const google = JSON.parse(fs.readFileSync(googleFile, 'utf8'))
    if (
      !google.client.some(
        (x) =>
          x.client_info?.android_client_info?.package_name ===
          config.android.package,
      )
    )
      throw Error('google-services.json harus untuk id.nala.personal.')
    if (
      process.env.FIREBASE_PROJECT_ID &&
      google.project_info.project_id !== process.env.FIREBASE_PROJECT_ID
    )
      throw Error('Project Firebase di Android dan server berbeda.')
  }
  return {
    ...config,
    plugins: ['expo-notifications'],
    android: {
      ...config.android,
      ...(enabled ? { googleServicesFile: googleFile } : {}),
    },
    extra: { androidPush: enabled },
  }
}
