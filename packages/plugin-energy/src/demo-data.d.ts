export type EnergyDemoPage = 'platforms' | 'bots' | 'packages' | 'orders' | 'trades' | 'quickOrders' | 'trusteeship' | 'bishu' | 'bindConfig' | 'bindings' | 'grants'
export type EnergyDemoRecord = { title: string; fields: Array<[string, string]> }
export declare const energyDemoData: Readonly<Record<EnergyDemoPage, EnergyDemoRecord[]>>
