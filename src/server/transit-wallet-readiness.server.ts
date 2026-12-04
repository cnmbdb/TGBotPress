import { readFileSync } from 'node:fs'
import { transitWalletRuntimeStatus } from '@tgbotpress/plugin-transit/readiness.js'

export function transitWalletRuntimeStatusFromEnv(env: NodeJS.ProcessEnv = process.env) {
  let publicKeyPem: string | undefined
  try {
    const path = env.TRON_RSA_PUBLIC_KEY_PATH
    publicKeyPem = (path ? readFileSync(path, 'utf8') : env.TRON_RSA_PUBLIC_KEY)?.replace(/\\n/g, '\n').trim()
  } catch { /* Readiness is a boolean only; never expose key contents. */ }
  return transitWalletRuntimeStatus({ publicKeyPem, signerUrl: env.TRON_SIGNER_URL, signerToken: env.TRON_SIGNER_TOKEN, appEnvironment: env.APP_ENV })
}
