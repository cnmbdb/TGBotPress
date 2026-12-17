import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { test } from 'node:test'

test('claw proof is requested only after the game calls it, and is scoped to this verification', async () => {
  const source = await readFile(new URL('../public/captcha/telegram-proof.js', import.meta.url), 'utf8')
  const control = {dataset: {siteKey:'example-site-key', cdata:'a'.repeat(64)}}
  let options, renders = 0, executions = 0, removed = 0
  const window = {turnstile: {
    render(el, params) { assert.equal(el, control); renders++; options = params; return 'mock-widget' },
    execute(el) { assert.equal(el, control); executions++; queueMicrotask(() => options.callback('mock-proof')) },
    remove(id) { assert.equal(id, 'mock-widget'); removed++ },
  }}
  vm.runInNewContext(source, {document:{getElementById: () => control},window,setTimeout,clearTimeout,Error})
  assert.equal(renders, 0)
  assert.equal(executions, 0)
  assert.equal(await window.telegramClawVerificationProof(), 'mock-proof')
  assert.equal(options.action, 'telegram_verify')
  assert.equal(options.cData, control.dataset.cdata)
  assert.equal(options.appearance, 'interaction-only')
  assert.equal(removed, 1)
})
