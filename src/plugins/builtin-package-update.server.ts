import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { pluginCatalog } from './catalog'

const execFileAsync = promisify(execFile)
const registry = 'https://registry.npmjs.org'
const maxPackageBytes = 50 * 1024 * 1024
const builtinPackageNames = new Map<string, string>(pluginCatalog.map(plugin => [plugin.id, `@tgbotpress/plugin-${plugin.id}`]))
const runtimeReloadMessageType = 'tgbotpress:plugin-runtime-reload'

export function canRequestBuiltinPluginRuntimeReload() {
  const child = process as unknown as { send?: unknown; connected?: boolean }
  return process.env.PLATFORM_PROCESS_MODE === 'all' && typeof child.send === 'function' && child.connected !== false
}

export function requestBuiltinPluginRuntimeReload(pluginId: string, version: string) {
  const send = (process as unknown as { send?: (message: unknown) => boolean }).send
  if (typeof send !== 'function') return false
  try {
    send.call(process, { type: runtimeReloadMessageType, pluginId, version })
    return true
  } catch {
    return false
  }
}

function root() {
  return resolve(process.env.PLATFORM_PLUGIN_DIR || join(process.env.MEDIA_STORAGE_ROOT || process.cwd(), 'plugin-overrides'))
}
export async function loadedBuiltinPluginVersion(pluginId: string) {
  const packageName = builtinPackageNames.get(pluginId)
  if (!packageName) return null
  try {
    const packageJson = JSON.parse(await readFile(resolve(process.cwd(), 'node_modules', ...packageName.split('/'), 'package.json'), 'utf8')) as { version?: unknown }
    return typeof packageJson.version === 'string' ? packageJson.version : null
  } catch {
    return null
  }
}

export async function installBuiltinNpmPackageUpdate(pluginId: string, version: string) {
  if (!pluginCatalog.some(plugin => plugin.id === pluginId)) throw new Error('plugin_update_id_invalid')
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/u.test(version)) throw new Error('plugin_update_version_invalid')
  const packageName = `@tgbotpress/plugin-${pluginId}`
  const metadataResponse = await fetch(`${registry}/${packageName.replace('/', '%2f')}/${encodeURIComponent(version)}`, { headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(15_000) })
  if (!metadataResponse.ok) throw new Error(`plugin_update_metadata_http_${metadataResponse.status}`)
  const metadata = await metadataResponse.json() as { name?: unknown; version?: unknown; dist?: { tarball?: unknown; integrity?: unknown } }
  if (metadata.name !== packageName || metadata.version !== version || typeof metadata.dist?.integrity !== 'string' || !metadata.dist.integrity.startsWith('sha512-')) throw new Error('plugin_update_metadata_invalid')
  const tarball = new URL(String(metadata.dist.tarball))
  if (tarball.protocol !== 'https:' || tarball.hostname !== 'registry.npmjs.org' || tarball.port || tarball.username || tarball.password) throw new Error('plugin_update_tarball_origin_invalid')
  const response = await fetch(tarball, { headers: { Accept: 'application/octet-stream' }, redirect: 'error', signal: AbortSignal.timeout(30_000) })
  if (!response.ok) throw new Error(`plugin_update_tarball_http_${response.status}`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.byteLength > maxPackageBytes) throw new Error('plugin_update_package_too_large')
  const actualIntegrity = `sha512-${createHash('sha512').update(bytes).digest('base64')}`
  if (actualIntegrity !== metadata.dist.integrity) throw new Error('plugin_update_integrity_mismatch')
  const versionDir = join(root(), pluginId, `${version.replaceAll('.', '_')}-${actualIntegrity.slice(7, 23)}`)
  await mkdir(versionDir, { recursive: true })
  const archivePath = join(versionDir, 'package.tgz')
  await writeFile(archivePath, bytes)
  // Keep npm in the host app root: production NODE_OPTIONS may preload host
  // dependencies such as reflect-metadata, which are unavailable in the empty staging dir.
  await execFileAsync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--omit=dev', '--prefix', versionDir, archivePath], { cwd: process.cwd() })
  const packageRoot = join(versionDir, 'node_modules', ...packageName.split('/'))
  const packageJson = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8')) as { name?: unknown; version?: unknown }
  if (packageJson.name !== packageName || packageJson.version !== version) throw new Error('plugin_update_package_identity_mismatch')
  const entry = join(packageRoot, 'src', 'index.js')
  const imported = await import(`${pathToFileURL(entry).href}?update-check=${randomUUID()}`) as { manifest?: { id?: string; version?: string; hostRange?: string } }
  if (imported.manifest?.id !== pluginId || imported.manifest.version !== version) throw new Error('plugin_update_export_identity_mismatch')
  const range = /^>=(\d+)\.(\d+)\.(\d+) <(\d+)\.(\d+)\.(\d+)$/u.exec(imported.manifest.hostRange ?? '')
  if (!range) throw new Error('plugin_update_host_range_invalid')
  const current = [1, 0, 0], minimum = range.slice(1, 4).map(Number), maximum = range.slice(4, 7).map(Number)
  const compare = (a: number[], b: number[]) => a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!
  if (compare(current, minimum) < 0 || compare(current, maximum) >= 0) throw new Error('plugin_update_host_incompatible')
  const markerPath = join(root(), pluginId, 'active.json')
  const temporaryPath = `${markerPath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, JSON.stringify({ pluginId, packageName, version, installPath: versionDir }), { flag: 'wx', mode: 0o600 })
  await rename(temporaryPath, markerPath)
  return { pluginId, packageName, version, installPath: versionDir }
}
