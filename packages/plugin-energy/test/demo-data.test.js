import { test } from 'node:test'
import assert from 'node:assert/strict'
import { energyDemoData } from '../src/demo-data.js'

test('energy plugin ships read-only examples for every energy management view', () => {
  assert.deepEqual(Object.keys(energyDemoData).sort(), [
    'bindConfig', 'bindings', 'bishu', 'bots', 'grants', 'orders', 'packages', 'platforms', 'quickOrders', 'trades', 'trusteeship',
  ])
  for (const [page, examples] of Object.entries(energyDemoData)) {
    assert.ok(examples.length > 0, `${page} includes an example`)
    for (const example of examples) {
      assert.ok(example.title)
      assert.ok(example.fields.length > 0)
      for (const [label, value] of example.fields) assert.ok(label && value)
    }
  }
})
