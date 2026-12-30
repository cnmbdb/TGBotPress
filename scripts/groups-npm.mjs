import { createHash, randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { readBuiltinPluginContract } from './builtin-plugin-contract.mjs'

const version = '0.1.8'
const digest = 'tQDWINSnYGjcUgz9/XnY/JG+bJByhiXNjw+Y8yUTfZ02ZNzSMeuOgzYjd9rYxV6MQ6eewAe5e8DWT85EzT52Yg=='
const filename = 'plugin-groups-' + version + '.tgz'
const valid = bytes => createHash('sha512').update(bytes).digest('base64') === digest

// Only needed when there is no usable administrator-selected installation.
export async function groupsNpmFallback(root, download = fetch) {
  const cache = join(root, '.npm-cache')
  const archive = join(cache, filename)
  const target = resolve('packages', 'npm-groups-' + version)
  const check = dir => readBuiltinPluginContract(dir, 'groups', version, { preflight: true })
  try {
    await check(target)
    return target
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  await mkdir(cache, { recursive: true })
  let bytes = await readFile(archive).catch(error => {
    if (error.code !== 'ENOENT') throw error
    return Buffer.alloc(0)
  })
  if (!valid(bytes)) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const response = await download('https://registry.npmjs.org/@tgbotpress/plugin-groups/-/' + filename,
          { signal: AbortSignal.timeout(12000), redirect: 'error' })
        if (!response.ok) throw new Error('Groups npm HTTP ' + response.status)
        bytes = Buffer.from(await response.arrayBuffer())
        break
      } catch (error) {
        if (attempt === 3) throw error
      }
    }
    if (!valid(bytes)) throw new Error('Groups npm integrity mismatch')
    const temp = archive + '.' + randomUUID()
    await writeFile(temp, bytes, { flag: 'wx' })
    await rename(temp, archive)
  }
  const stage = await mkdtemp(resolve('packages', '.groups-'))
  try {
    execFileSync('tar', ['-xzf', '-', '--strip-components=1', '--no-same-owner', '-C', stage], { input: bytes })
    await check(stage)
    await rename(stage, target)
    return target
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}
