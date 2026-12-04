import { constants, createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey, privateDecrypt, randomBytes, type KeyObject } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { encryptRsaV2 } from './rsa-storage.server'

const maxStoredLength = 3000
export type PlatformSecretPurpose = 'energy-platform-api-key' | 'premium-platform-secret'
function configuredPublicKey() {
  const path = process.env.TRON_RSA_PUBLIC_KEY_PATH
  const raw = (path ? readFileSync(path, 'utf8') : process.env.TRON_RSA_PUBLIC_KEY)?.replace(/\\n/g, '\n').trim()
  return raw ? createPublicKey(raw) : null
}
function aesKey(purpose: PlatformSecretPurpose) {
  const source = process.env.APP_KEY || process.env.APP_SECRET || ''
  if (source.length < 32) throw new Error('PLATFORM_SECRET_KEY_UNAVAILABLE')
  return createHash('sha256').update(`TGBotPress:${purpose}:v3\0`).update(source).digest()
}
function privateKey(): KeyObject {
  const path = process.env.TRON_RSA_PRIVATE_KEY_PATH
  const raw = (path ? readFileSync(path, 'utf8') : process.env.TRON_RSA_PRIVATE_KEY)?.replace(/\\n/g, '\n').trim()
  if (!raw) throw new Error('RSA_PRIVATE_KEY_UNAVAILABLE')
  return createPrivateKey(raw)
}

/** Keep the existing RSA format when configured, otherwise use the app's persistent secret. */
export function encryptPlatformSecret(value: string, purpose: PlatformSecretPurpose = 'energy-platform-api-key') {
  const publicKey = configuredPublicKey()
  if (publicKey) return encryptRsaV2(value, publicKey, maxStoredLength)
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', aesKey(purpose), iv)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  const result = `v3:${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`
  if (!value.length || result.length > maxStoredLength) throw new RangeError('API 密钥长度超出存储限制')
  return result
}

/** Read new AES-GCM records and retain compatibility with legacy RSA v1/v2 keys. */
export function decryptPlatformSecret(ciphertext: string, purpose: PlatformSecretPurpose = 'energy-platform-api-key') {
  if (ciphertext.startsWith('v3:')) {
    const [iv, tag, data, extra] = ciphertext.slice(3).split('.')
    if (!iv || !tag || data === undefined || extra !== undefined) throw new Error('PLATFORM_SECRET_CIPHERTEXT_INVALID')
    const decipher = createDecipheriv('aes-256-gcm', aesKey(purpose), Buffer.from(iv, 'base64url'))
    decipher.setAuthTag(Buffer.from(tag, 'base64url'))
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8')
  }
  const key = privateKey(), bytes = (key.asymmetricKeyDetails?.modulusLength ?? 0) / 8
  if (!Number.isSafeInteger(bytes) || bytes < 256) throw new Error('RSA_KEY_INVALID')
  const versioned = ciphertext.startsWith('v2:'), encoded = (versioned ? ciphertext.slice(3) : ciphertext).replace(/-/g, '+').replace(/_/g, '/')
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error('RSA_CIPHERTEXT_INVALID')
  const encrypted = Buffer.from(encoded, 'base64')
  if (!encrypted.length || encrypted.length % bytes) throw new Error('RSA_CIPHERTEXT_INVALID')
  const parts: Buffer[] = []
  for (let offset = 0; offset < encrypted.length; offset += bytes) {
    parts.push(privateDecrypt(versioned
      ? { key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha1' }
      : { key, padding: constants.RSA_PKCS1_PADDING }, encrypted.subarray(offset, offset + bytes)))
  }
  return Buffer.concat(parts).toString('utf8')
}
