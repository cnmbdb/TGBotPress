import assert from 'node:assert/strict'
import { test } from 'node:test'
import { builtinPluginUpdateFailure, installBuiltinNpmPackageUpdate } from './builtin-package-update.server'

test('npm metadata HTML is rejected with a safe diagnosis before installation', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('<!doctype html>unexpected data', {headers:{'content-type':'text/html'}}))
  await assert.rejects(installBuiltinNpmPackageUpdate('groups','0.1.2'), (error: unknown) => {
    const result = builtinPluginUpdateFailure(error)
    return result.code === 'plugin_update_metadata_not_json' && !result.message.includes('html')
  })
  assert.equal(fetch.mock.callCount(), 1)
})

test('staging failure reports storage errors without exposing the file path or command', () => {
  const error = Object.assign(new Error('local private path or credential'), {code:'EACCES'})
  assert.equal(builtinPluginUpdateFailure(error).code, 'plugin_update_storage')
  assert.doesNotMatch(builtinPluginUpdateFailure(error).message, /private path|credential/)
})
