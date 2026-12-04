import { test } from 'node:test'
import assert from 'node:assert/strict'
import { builtinPluginRuntimeImports, shouldExternalizeBuiltinPluginRuntimeImport } from './builtin-plugin-runtime-imports.mjs'

test('built-in npm plugin imports stay runtime-resolved in SSR and bundled in client builds', () => {
  for (const specifier of [
    '@tgbotpress/plugin-premium/admin-api',
    '@tgbotpress/plugin-premium/fulfillment',
    '@tgbotpress/plugin-energy/nl-api',
  ]) {
    assert.equal(shouldExternalizeBuiltinPluginRuntimeImport(specifier, true), true)
    assert.deepEqual(builtinPluginRuntimeImports.resolveId(specifier, undefined, { ssr: true }), { id: specifier, external: true })
    assert.equal(shouldExternalizeBuiltinPluginRuntimeImport(specifier, false), false)
    assert.equal(builtinPluginRuntimeImports.resolveId(specifier, undefined, { ssr: false }), null)
  }
  assert.equal(shouldExternalizeBuiltinPluginRuntimeImport('react', true), false)
})
