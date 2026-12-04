export type NlApiRechargeAction = 'history' | 'create'
export type NlApiRechargeRequest = { action: 'history'; username: string; password: string } | { action: 'create'; username: string; password: string; amountTrx: number }
export declare const NL_API_DEFAULT_BASE_URL: string
export declare const NL_API_ENDPOINTS: Readonly<{ accountInfo: string; energyRental: string; rechargeOrders: string }>
export declare function createNlApiRechargeRequest(action: NlApiRechargeAction, username: string, password: string, amountTrx?: number): NlApiRechargeRequest
