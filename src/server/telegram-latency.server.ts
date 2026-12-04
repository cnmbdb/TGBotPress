export type TelegramLatencyOutcome = 'processed' | 'failed' | 'deferred'
export type TelegramLatencySample = {
  botRid: number
  updateTypes: string[]
  queueMs: number
  handlerMs: number
  outcome: TelegramLatencyOutcome
}

type Window = {
  key: string
  botRid: number
  updateTypes: string[]
  startedAt: number
  samples: Array<Pick<TelegramLatencySample, 'queueMs' | 'handlerMs'>>
  seen: number
  outcomes: Record<TelegramLatencyOutcome, number>
}

function percentile(values: number[], fraction: number) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? 0
}

function roundMs(value: number) {
  return Math.round(value * 10) / 10
}

export function createTelegramLatencyReporter(options: {
  emit: (summary: Record<string, unknown>) => void
  windowMs?: number
  maxSamples?: number
}) {
  const windowMs = options.windowMs ?? 60_000
  const maxSamples = options.maxSamples ?? 2_048
  const windows = new Map<string, Window>()

  const emitWindow = (window: Window, endedAt: number) => {
    const queue = window.samples.map(sample => sample.queueMs)
    const handler = window.samples.map(sample => sample.handlerMs)
    options.emit({
      event: 'telegram_update_latency',
      botRid: window.botRid,
      updateTypes: window.updateTypes,
      windowStartedAt: new Date(window.startedAt).toISOString(),
      windowEndedAt: new Date(endedAt).toISOString(),
      count: window.seen,
      sampled: window.samples.length,
      outcomes: window.outcomes,
      queueMsP50: roundMs(percentile(queue, 0.5)),
      queueMsP95: roundMs(percentile(queue, 0.95)),
      handlerMsP50: roundMs(percentile(handler, 0.5)),
      handlerMsP95: roundMs(percentile(handler, 0.95)),
    })
  }

  return {
    record(sample: TelegramLatencySample, at = Date.now()) {
      const updateTypes = [...sample.updateTypes].sort()
      const key = `${sample.botRid}:${updateTypes.join(',')}`
      let window = windows.get(key)
      if (window && at - window.startedAt >= windowMs) {
        emitWindow(window, at)
        windows.delete(key)
        window = undefined
      }
      if (!window) {
        window = {
          key,
          botRid: sample.botRid,
          updateTypes,
          startedAt: at,
          samples: [],
          seen: 0,
          outcomes: { processed: 0, failed: 0, deferred: 0 },
        }
        windows.set(key, window)
      }
      window.seen++
      window.outcomes[sample.outcome]++
      if (window.samples.length < maxSamples) {
        window.samples.push({ queueMs: sample.queueMs, handlerMs: sample.handlerMs })
      }
    },
    flush(at = Date.now()) {
      for (const [key, window] of windows) {
        if (at - window.startedAt < windowMs) continue
        emitWindow(window, at)
        windows.delete(key)
      }
    },
    close() {
      for (const window of windows.values()) emitWindow(window, Date.now())
      windows.clear()
    },
  }
}
