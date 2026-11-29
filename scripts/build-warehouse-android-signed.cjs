const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const root = path.resolve(__dirname, '..')
const secretDirectory = path.resolve(
  process.env.WAREHOUSE_ANDROID_SIGNING_SECRET_DIR
    || path.join(os.homedir(), '.codex', 'secrets', 'dataplus-warehouse-android'),
)
const keystore = path.join(secretDirectory, 'android-release-v2.keystore')
const passwordFile = path.join(secretDirectory, 'signing-password.dpapi')

function readProtectedPassword() {
  if (process.env.WAREHOUSE_ANDROID_KEYSTORE_PASSWORD) {
    return process.env.WAREHOUSE_ANDROID_KEYSTORE_PASSWORD
  }
  if (process.platform !== 'win32') {
    throw new Error('Set WAREHOUSE_ANDROID_KEYSTORE_PASSWORD for signed builds outside Windows.')
  }
  if (!fs.existsSync(passwordFile)) {
    throw new Error(`Protected signing password not found: ${passwordFile}`)
  }

  const command = [
    "$ErrorActionPreference='Stop'",
    "Add-Type -AssemblyName 'System.Security.Cryptography.ProtectedData'",
    "$entropy=[Text.Encoding]::UTF8.GetBytes('DataPlus Warehouse Android signing v2')",
    "$protected=[Convert]::FromBase64String([IO.File]::ReadAllText($env:DATAPLUS_ANDROID_PASSWORD_FILE).Trim())",
    '$clear=[System.Security.Cryptography.ProtectedData]::Unprotect($protected,$entropy,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '$password=[Text.Encoding]::UTF8.GetString($clear)',
    '[Console]::Out.Write($password)',
  ].join('; ')
  const result = spawnSync('pwsh.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    env: { ...process.env, DATAPLUS_ANDROID_PASSWORD_FILE: passwordFile },
    encoding: 'utf8',
    windowsHide: true,
  })
  if (result.error) throw result.error
  if (result.status !== 0 || !result.stdout) {
    throw new Error(`Unable to decrypt the Warehouse Android signing password: ${String(result.stderr || '').trim()}`)
  }
  return result.stdout
}

if (!fs.existsSync(process.env.WAREHOUSE_ANDROID_KEYSTORE || keystore)) {
  throw new Error(`Warehouse Android signing keystore not found: ${process.env.WAREHOUSE_ANDROID_KEYSTORE || keystore}`)
}

let password = readProtectedPassword()
const result = spawnSync(process.execPath, [path.join(__dirname, 'build-warehouse-android.cjs')], {
  cwd: root,
  env: {
    ...process.env,
    WAREHOUSE_ANDROID_KEYSTORE: process.env.WAREHOUSE_ANDROID_KEYSTORE || keystore,
    WAREHOUSE_ANDROID_KEYSTORE_PASSWORD: password,
    WAREHOUSE_ANDROID_KEY_PASSWORD: process.env.WAREHOUSE_ANDROID_KEY_PASSWORD || password,
    WAREHOUSE_ANDROID_KEY_ALIAS: process.env.WAREHOUSE_ANDROID_KEY_ALIAS || 'datapluswarehouse',
  },
  stdio: 'inherit',
})
password = undefined
if (result.error) throw result.error
process.exit(result.status || 0)
