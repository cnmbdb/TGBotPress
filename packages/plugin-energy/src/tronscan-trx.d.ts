export type TronScanTrxTransfer = { hash: string; from: string; timestamp: string; amount: string }
export declare const TRONSCAN_TRX_PAGE_SIZE: number
export declare const TRONSCAN_TRX_MAX_OFFSET: number
export declare function tronScanTrxPageUrl(wallet: string, startTimestamp: string, endTimestamp: string, offset: number): URL
export declare function parseTronScanTrxPage(payload: unknown, wallet: string): { count: number; trades: TronScanTrxTransfer[] }
