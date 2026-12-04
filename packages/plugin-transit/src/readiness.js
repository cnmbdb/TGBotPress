import { createPublicKey } from 'node:crypto'

export function transitWalletRuntimeStatus({ publicKeyPem, signerUrl, signerToken, appEnvironment = 'production' } = {}) {
  let privateKeyEncryptionReady = false
  try {
    const key = publicKeyPem ? createPublicKey(publicKeyPem) : null
    const bits = key?.asymmetricKeyDetails?.modulusLength
    privateKeyEncryptionReady = !!bits && bits >= 2048 && bits % 8 === 0
  } catch { /* Readiness is a boolean only; never expose key material. */ }

  let signerReady = false
  if (typeof signerUrl === 'string' && signerUrl.trim() && typeof signerToken === 'string' && signerToken.trim().length >= 32) {
    try {
      const url = new URL(signerUrl.trim()), runtime = String(appEnvironment || 'production').toLowerCase()
      signerReady = !url.username && !url.password && !url.search && !url.hash &&
        (url.protocol === 'https:' || ['local', 'dev', 'development'].includes(runtime))
    } catch { /* Invalid signer URL remains not ready. */ }
  }
  return { privateKeyEncryptionReady, signerReady }
}
