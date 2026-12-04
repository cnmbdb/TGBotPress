import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTelegramLatencyReporter } from './telegram-latency.server'

test('aggregates queue and handler percentiles by bot and update type without retaining message data', () => {
  const output: Array<Record<string, unknown>> = []
  const reporter = createTelegramLatencyReporter({ emit: event => output.push(event), windowMs: 60_000 })
  reporter.record({ botRid: 7, updateTypes: ['message'], queueMs: 100, handlerMs: 300, outcome: 'processed' }, 1_000)
  reporter.record({ botRid: 7, updateTypes: ['message'], queueMs: 900, handlerMs: 1_200, outcome: 'failed' }, 2_000)
  reporter.record({ botRid: 8, updateTypes: ['callback_query'], queueMs: 15, handlerMs: 35, outcome: 'deferred' }, 2_000)
  reporter.flush(62_001)

  assert.equal(output.length, 2)
  assert.deepEqual(output[0], {
    event: 'telegram_update_latency',
    botRid: 7,
    updateTypes: ['message'],
    windowStartedAt: new Date(1_000).toISOString(),
    windowEndedAt: new Date(62_001).toISOString(),
    count: 2,
    sampled: 2,
    outcomes: { processed: 1, failed: 1, deferred: 0 },
    queueMsP50: 100,
    queueMsP95: 900,
    handlerMsP50: 300,
    handlerMsP95: 1200,
  })
  assert.equal(JSON.stringify(output).includes('message body'), false)
})

test('caps retained samples and flushes the previous window before recording a later sample', () => {
  const output: Array<Record<string, unknown>> = []
  const reporter = createTelegramLatencyReporter({ emit: event => output.push(event), windowMs: 100, maxSamples: 1 })
  reporter.record({ botRid: 7, updateTypes: ['message'], queueMs: 10, handlerMs: 20, outcome: 'processed' }, 1_000)
  reporter.record({ botRid: 7, updateTypes: ['message'], queueMs: 99, handlerMs: 88, outcome: 'processed' }, 1_101)
  assert.equal(output.length, 1)
  assert.equal(output[0]?.count, 1)
  assert.equal(output[0]?.sampled, 1)
  reporter.close()
  assert.equal(output.length, 2)
})
