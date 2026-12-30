import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { activateBuiltinPackageOverrides } from './builtin-plugin-overrides.mjs'

test('npm Groups bootstrap, offline restart and existing installation', async t => {
  const cwd = process.cwd()
  const app = await mkdtemp(join(tmpdir(), 'groups-npm-'))
  const root = join(app, 'volume')
  const slot = join(app, 'node_modules/@tgbotpress/plugin-groups')
  const env = process.env
  t.after(async () => {
    process.chdir(cwd)
    process.env = env
    await rm(app, { recursive: true, force: true })
  })
  process.env = { ...env, PLATFORM_PLUGIN_DIR: root, GROUPS_NPM_ONLY: '1' }
  process.chdir(app)
  await mkdir('packages')
  await mkdir('node_modules/@tgbotpress', { recursive: true })
  for (const dep of ['zod','@tgbotpress/plugin-sdk','react','lucide-react','@tanstack']) {
    await symlink(join(cwd, 'node_modules', dep), join('node_modules', dep))
  }
  const request = t.mock.method(globalThis, 'fetch', async () => new Response('invalid'))
  await assert.rejects(activateBuiltinPackageOverrides(), /integrity mismatch/)
  const data = process.env.GROUPS_TEST_ARCHIVE ? await readFile(process.env.GROUPS_TEST_ARCHIVE) : null
  if (!data) { t.diagnostic('Set GROUPS_TEST_ARCHIVE to exercise installation and restart'); return }
  request.mock.mockImplementation(async () => new Response(data))
  await activateBuiltinPackageOverrides()
  const target = await realpath(slot)
  assert.equal(JSON.parse(await readFile(join(slot,'package.json'))).version, '0.1.8')
  await rm(target, { recursive: true })
  request.mock.mockImplementation(async () => { throw Error('offline') })
  await activateBuiltinPackageOverrides()
  assert.equal(await realpath(slot), target)
  await rm(root + '/.npm-cache', { recursive: true })
  await rm(target, { recursive: true })
  const installPath = join(root, 'groups', 'existing')
  const existing = join(installPath, 'node_modules/@tgbotpress/plugin-groups')
  await mkdir(join(installPath, 'node_modules/@tgbotpress'), { recursive: true })
  const { cp } = await import('node:fs/promises')
  await cp(join(cwd, 'packages/plugin-groups'), existing, { recursive: true })
  const version = JSON.parse(await readFile(join(existing, 'package.json'))).version
  const marker = JSON.stringify({ pluginId:'groups', packageName:'@tgbotpress/plugin-groups', version, installPath })
  await writeFile(join(root,'groups/active.json'), marker)
  await activateBuiltinPackageOverrides()
  assert.equal(await realpath(slot), existing)
  assert.equal(await readFile(join(root,'groups/active.json'),'utf8'), marker)
  assert.equal(request.mock.callCount(), 2)
})
