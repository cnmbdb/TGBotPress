import type { EnergyBalancePaymentOption } from './payment-options.js'
export declare function energyPackagePurchaseMessage(input: {
  username?: string
  notes?: string | null
  packageName: string
  energyAmount: number
  paymentOptions: EnergyBalancePaymentOption[]
  trxPrice: string
  usdtPrice: string
  receiveWallet?: string | null
}): string
