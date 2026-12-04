import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const execFileAsync = promisify(execFile)

test('npm can install a plugin into its override prefix while resolving host NODE_OPTIONS', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tgbotpress-npm-prefix-'))
  const fixture = join(root, 'fixture'), stage = join(root, 'stage')
  await mkdir(fixture)
  await mkdir(stage)
  await writeFile(join(fixture, 'package.json'), JSON.stringify({ name: 'tgbotpress-prefix-fixture', version: '1.0.0' }))
  await writeFile(join(fixture, 'index.js'), 'export const ok = true\n')
  try {
    await execFileAsync('npm', ['pack', '--pack-destination', root], { cwd: fixture })
    const archive = join(root, 'tgbotpress-prefix-fixture-1.0.0.tgz')
    await execFileAsync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--omit=dev', '--prefix', stage, archive], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_OPTIONS: '--import=reflect-metadata' },
    })
    const installed = JSON.parse(await readFile(join(stage, 'node_modules/tgbotpress-prefix-fixture/package.json'), 'utf8'))
    assert.equal(installed.version, '1.0.0')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
