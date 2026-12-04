export type TransitWalletRuntimeStatus = { privateKeyEncryptionReady: boolean; signerReady: boolean }
export declare function transitWalletRuntimeStatus(input?: {
  publicKeyPem?: string
  signerUrl?: string
  signerToken?: string
  appEnvironment?: string
}): TransitWalletRuntimeStatus
