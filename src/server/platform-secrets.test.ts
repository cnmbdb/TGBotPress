import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, privateDecrypt, constants } from 'node:crypto'
import { decryptPlatformSecret, encryptPlatformSecret } from './platform-secrets.server'

const envKeys = ['TRON_RSA_PUBLIC_KEY', 'TRON_RSA_PUBLIC_KEY_PATH', 'TRON_RSA_PRIVATE_KEY', 'TRON_RSA_PRIVATE_KEY_PATH', 'APP_KEY', 'APP_SECRET'] as const
function withEnv(values: Partial<Record<typeof envKeys[number], string | undefined>>, run: () => void) {
  const before = Object.fromEntries(envKeys.map(key => [key, process.env[key]]))
  for (const key of envKeys) delete process.env[key]
  for (const [key, value] of Object.entries(values)) if (value !== undefined) process.env[key] = value
  try { run() } finally {
    for (const key of envKeys) {
      const value = before[key]
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

test('energy API keys save and decrypt with APP_KEY when RSA keys are not configured', () => {
  withEnv({ APP_KEY: 'fixture-app-key-that-is-at-least-32-bytes-long' }, () => {
    const encrypted = encryptPlatformSecret('nl-api-password-fixture')
    assert.match(encrypted, /^v3:/)
    assert.doesNotMatch(encrypted, /nl-api-password-fixture/)
    assert.equal(decryptPlatformSecret(encrypted), 'nl-api-password-fixture')
    const [prefix, iv, tag, data] = encrypted.match(/^(v3:)([^.]+)\.([^.]+)\.(.*)$/) ?? []
    assert.ok(prefix && iv && tag && data)
    const changedTag = tag.startsWith('A') ? 'B' + tag.slice(1) : 'A' + tag.slice(1)
    assert.throws(() => decryptPlatformSecret(`${prefix}${iv}.${changedTag}.${data}`))
  })
})

test('energy API keys retain RSA v2 compatibility when an RSA key pair is configured', () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const publicKey = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString()
  const privateKey = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
  withEnv({ TRON_RSA_PUBLIC_KEY: publicKey, TRON_RSA_PRIVATE_KEY: privateKey }, () => {
    const encrypted = encryptPlatformSecret('legacy-compatible-fixture')
    assert.match(encrypted, /^v2:/)
    assert.equal(decryptPlatformSecret(encrypted), 'legacy-compatible-fixture')
    const cipher = Buffer.from(encrypted.slice(3), 'base64')
    assert.equal(privateDecrypt({ key: pair.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha1' }, cipher).toString(), 'legacy-compatible-fixture')
  })
})

test('premium platform secrets use a distinct APP_KEY encryption context', () => {
  withEnv({ APP_KEY: 'fixture-app-key-that-is-at-least-32-bytes-long' }, () => {
    const encrypted = encryptPlatformSecret('premium-cookie-fixture', 'premium-platform-secret')
    assert.match(encrypted, /^v3:/)
    assert.equal(decryptPlatformSecret(encrypted, 'premium-platform-secret'), 'premium-cookie-fixture')
    assert.throws(() => decryptPlatformSecret(encrypted, 'energy-platform-api-key'))
  })
})

test('energy API key encryption fails clearly when neither RSA nor a stable app key exists', () => {
  withEnv({}, () => assert.throws(() => encryptPlatformSecret('fixture'), /PLATFORM_SECRET_KEY_UNAVAILABLE/))
})
