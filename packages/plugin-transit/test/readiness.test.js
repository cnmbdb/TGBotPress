import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { transitWalletRuntimeStatus } from '../src/readiness.js'

test('transit runtime reports missing private-key encryption and signer configuration', () => {
  assert.deepEqual(transitWalletRuntimeStatus(), { privateKeyEncryptionReady: false, signerReady: false })
})

test('transit runtime accepts a strong RSA key and authenticated HTTPS signer', () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const publicKeyPem = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString()
  assert.deepEqual(transitWalletRuntimeStatus({ publicKeyPem, signerUrl: 'https://signer.example.test', signerToken: '0'.repeat(32) }), {
    privateKeyEncryptionReady: true,
    signerReady: true,
  })
})

test('transit runtime rejects weak RSA keys, short signer tokens, and production HTTP signers', () => {
  const weak = generateKeyPairSync('rsa', { modulusLength: 1024 }).publicKey.export({ type: 'spki', format: 'pem' }).toString()
  assert.deepEqual(transitWalletRuntimeStatus({ publicKeyPem: weak, signerUrl: 'http://signer.test', signerToken: 'short' }), {
    privateKeyEncryptionReady: false,
    signerReady: false,
  })
})
