import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { transitWalletRuntimeStatusFromEnv } from './transit-wallet-readiness.server'

test('wallet readiness does not report key storage or signing ready when production config is absent', () => {
  assert.deepEqual(transitWalletRuntimeStatusFromEnv({ APP_ENV: 'production' } as NodeJS.ProcessEnv), {
    privateKeyEncryptionReady: false,
    signerReady: false,
  })
})

test('wallet readiness requires a strong RSA public key and an authenticated HTTPS signer', () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const publicKey = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString()
  const status = transitWalletRuntimeStatusFromEnv({
    APP_ENV: 'production',
    TRON_RSA_PUBLIC_KEY: publicKey,
    TRON_SIGNER_URL: 'https://signer.example.test',
    TRON_SIGNER_TOKEN: '0123456789abcdef0123456789abcdef',
  } as NodeJS.ProcessEnv)
  assert.deepEqual(status, { privateKeyEncryptionReady: true, signerReady: true })
})

test('production wallet signer readiness rejects HTTP and malformed URLs', () => {
  const token = '0123456789abcdef0123456789abcdef'
  assert.equal(transitWalletRuntimeStatusFromEnv({ APP_ENV: 'production', TRON_SIGNER_URL: 'http://signer.test', TRON_SIGNER_TOKEN: token } as NodeJS.ProcessEnv).signerReady, false)
  assert.equal(transitWalletRuntimeStatusFromEnv({ APP_ENV: 'production', TRON_SIGNER_URL: 'https://signer.test?token=x', TRON_SIGNER_TOKEN: token } as NodeJS.ProcessEnv).signerReady, false)
})
