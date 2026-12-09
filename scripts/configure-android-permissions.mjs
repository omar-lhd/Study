import { readFileSync, writeFileSync } from 'node:fs'

const manifestPath = 'android/app/src/main/AndroidManifest.xml'
let manifest = readFileSync(manifestPath, 'utf8')

const permissions = [
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.RECORD_AUDIO',
  'android.permission.CAMERA',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_FINE_LOCATION',
]
const declarations = permissions
  .filter((permission) => !manifest.includes('android:name="' + permission + '"'))
  .map((permission) => '    <uses-permission android:name="' + permission + '" />')
  .join('\n')

if (declarations) manifest = manifest.replace(/(<manifest[^>]*>)/, '$1\n' + declarations + '\n')
if (!manifest.includes('android.hardware.camera')) {
  manifest = manifest.replace(/(<application)/, '    <uses-feature android:name="android.hardware.camera" android:required="false" />\n    $1')
}
writeFileSync(manifestPath, manifest)
