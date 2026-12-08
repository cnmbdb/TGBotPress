export interface FastTransactionCandidate { enabled?: boolean; included?: boolean; executionResult?: string; txId?: string; from?: string | null; to?: string | null; expectedTo?: string; amountSun?: string | number; blockId?: string }
export type FastDecision = {eligible:false;reason:string} | {eligible:true;transactionId:string;blockId:string}
export declare function fastTransferDecision(input?: FastTransactionCandidate): FastDecision
export declare function selectFastPlatforms<T extends {fastMode?: unknown}>(platforms: T[]): T[]
export declare function fastPlatformAllowed(platform: {fast_mode_enabled?: unknown} | null, isFastUnfinalized: boolean): boolean
export declare function scanFastTrx(options: {pool:any; request:(input:string|URL, init?:RequestInit)=>Promise<Response>; wallets:Array<{rid:number;receive_wallet:string}>; key:string;now?:()=>Date;logger?:Pick<Console,'error'>;shouldContinue?:()=>boolean}): Promise<number>
export declare function reportUnfinalizedFastTrades(pool: any, logger?:Pick<Console,'error'>): Promise<number>
export declare function reconcileFastTrades(options:{pool:any;request:(input:string|URL, init?:RequestInit)=>Promise<Response>;key:string;logger?:Pick<Console,'error'>;shouldContinue?:()=>boolean}): Promise<number>
