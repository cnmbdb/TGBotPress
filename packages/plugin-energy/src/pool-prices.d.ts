export type DownstreamPoolPrices = {
  cost1HourTrx: string | null
  cost1DayTrx: string | null
  cost3DayTrx: string | null
  cost30DayTrx: string | null
  costBishuTrx: string | null
}

export declare function loadDownstreamPoolPrices(input: {
  username: string | null
  password: string | null
  comments?: unknown
  fetcher?: typeof fetch
}): Promise<DownstreamPoolPrices | null>
