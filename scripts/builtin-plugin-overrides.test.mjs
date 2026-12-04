import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { activateBuiltinPackageOverrides } from './builtin-plugin-overrides.mjs'

test('startup links the persisted npm package version used by plugin imports', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tgbotpress-plugin-overrides-'))
  const previousCwd = process.cwd()
  const previousPluginDir = process.env.PLATFORM_PLUGIN_DIR
  try {
    const app = join(root, 'app')
    const originalPackage = join(app, 'packages', 'plugin-transit')
    const overridePackage = join(root, 'overrides', 'transit', '0_1_1/node_modules/@tgbotpress/plugin-transit')
    await mkdir(originalPackage, { recursive: true })
    await mkdir(overridePackage, { recursive: true })
    await mkdir(join(app, 'node_modules/@tgbotpress'), { recursive: true })
    await writeFile(join(originalPackage, 'package.json'), JSON.stringify({name:'@tgbotpress/plugin-transit',version:'0.1.0',type:'module'}))
    await writeFile(join(overridePackage, 'package.json'), JSON.stringify({name:'@tgbotpress/plugin-transit',version:'0.1.1',type:'module'}))
    await mkdir(join(overridePackage, 'src'), { recursive: true })
    await writeFile(join(overridePackage, 'src/index.js'), "export const manifest={id:'transit',version:'0.1.1'}")
    await symlink(originalPackage, join(app, 'node_modules/@tgbotpress/plugin-transit'), 'dir')
    await writeFile(join(root, 'overrides/transit/active.json'), JSON.stringify({pluginId:'transit',packageName:'@tgbotpress/plugin-transit',version:'0.1.1',installPath:join(root,'overrides/transit/0_1_1')}))
    process.chdir(app)
    process.env.PLATFORM_PLUGIN_DIR = join(root, 'overrides')
    await activateBuiltinPackageOverrides()
    const resolved = await readFile(join(process.cwd(), 'node_modules/@tgbotpress/plugin-transit/package.json'), 'utf8')
    assert.equal(JSON.parse(resolved).version, '0.1.1')
    const bundled = await readFile(join(originalPackage, 'package.json'), 'utf8')
    assert.equal(JSON.parse(bundled).version, '0.1.0')
    const runtime = await import(`${pathToFileURL(join(process.cwd(), 'node_modules/@tgbotpress/plugin-transit/src/index.js')).href}?test=1`)
    assert.equal(runtime.manifest.version, '0.1.1')
    await activateBuiltinPackageOverrides()
    const resolvedAgain = await readFile(join(process.cwd(), 'node_modules/@tgbotpress/plugin-transit/package.json'), 'utf8')
    assert.equal(JSON.parse(resolvedAgain).version, '0.1.1')
  } finally {
    process.chdir(previousCwd)
    if (previousPluginDir === undefined) delete process.env.PLATFORM_PLUGIN_DIR
    else process.env.PLATFORM_PLUGIN_DIR = previousPluginDir
    await rm(root, { recursive: true, force: true })
  }
})

test('an invalid package override is backed up and falls back to the bundled package', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tgbotpress-plugin-overrides-fallback-'))
  const previousCwd = process.cwd()
  const previousPluginDir = process.env.PLATFORM_PLUGIN_DIR
  const previousError = console.error
  try {
    const app = join(root, 'app')
    const bundled = join(app, 'packages', 'plugin-energy')
    const override = join(root, 'overrides', 'energy', '0_1_3/node_modules/@tgbotpress/plugin-energy')
    const pluginRoot = join(root, 'overrides', 'energy')
    await mkdir(bundled, { recursive: true })
    await mkdir(override, { recursive: true })
    await mkdir(join(app, 'node_modules/@tgbotpress'), { recursive: true })
    await writeFile(join(bundled, 'package.json'), JSON.stringify({name:'@tgbotpress/plugin-energy',version:'0.1.2',type:'module'}))
    await writeFile(join(override, 'package.json'), JSON.stringify({name:'@tgbotpress/plugin-energy',version:'0.1.2',type:'module'}))
    await symlink(bundled, join(app, 'node_modules/@tgbotpress/plugin-energy'), 'dir')
    await writeFile(join(pluginRoot, 'active.json'), JSON.stringify({pluginId:'energy',packageName:'@tgbotpress/plugin-energy',version:'0.1.3',installPath:join(root,'overrides/energy/0_1_3')}))
    process.chdir(app)
    process.env.PLATFORM_PLUGIN_DIR = join(root, 'overrides')
    console.error = () => {}

    await activateBuiltinPackageOverrides()

    const loaded = JSON.parse(await readFile(join(app, 'node_modules/@tgbotpress/plugin-energy/package.json'), 'utf8'))
    assert.equal(loaded.version, '0.1.2')
    const files = await (await import('node:fs/promises')).readdir(pluginRoot)
    const backup = files.find(name => name.startsWith('active.json.disabled-') && name.endsWith('.bak'))
    assert.ok(backup)
    assert.deepEqual(JSON.parse(await readFile(join(pluginRoot, backup), 'utf8')), {
      pluginId:'energy',packageName:'@tgbotpress/plugin-energy',version:'0.1.3',installPath:join(root,'overrides/energy/0_1_3'),
    })
    await assert.rejects(readFile(join(pluginRoot, 'active.json')), error => error?.code === 'ENOENT')
    assert.equal(JSON.parse(await readFile(join(bundled, 'package.json'), 'utf8')).version, '0.1.2')
  } finally {
    process.chdir(previousCwd)
    console.error = previousError
    if (previousPluginDir === undefined) delete process.env.PLATFORM_PLUGIN_DIR
    else process.env.PLATFORM_PLUGIN_DIR = previousPluginDir
    await rm(root, { recursive: true, force: true })
  }
})
