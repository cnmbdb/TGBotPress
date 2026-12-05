export interface EnergyInitializationClient {
  query<T = unknown>(sql: string, values?: unknown[]): Promise<{ rows: T[]; rowCount: number | null }>
  release(): void
}

export interface EnergyInitializationPool {
  connect(): Promise<EnergyInitializationClient>
}

export declare function initializeEnergyPlugin(pool: EnergyInitializationPool): Promise<{
  skipped: boolean
  reason?: 'plugin_inactive'
  inserted: number
}>
