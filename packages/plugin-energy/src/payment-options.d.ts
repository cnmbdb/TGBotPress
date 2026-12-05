export type EnergyBalancePaymentOption = { payment: 'trx' | 'usd'; label: string }
export declare function energyBalancePaymentOptions(prices?: { trxPrice?: string | number | null; usdtPrice?: string | number | null }): EnergyBalancePaymentOption[]
