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

export function builtinPluginUpdateFailure(error: unknown) {
  const exact = error instanceof Error ? error.message : ''
  const system = error && typeof error === 'object' && 'code' in error ? error.code : undefined
  if (system === 'EACCES' || system === 'EPERM' || system === 'EROFS' || /^plugin_update_npm_storage$/.test(exact)) {
    return { code: 'plugin_update_storage', message: '插件更新目录或 npm 缓存不可写，请检查服务存储权限' }
  }
  if (/^plugin_update_(metadata|tarball)_(http_[1-5]\d{2}|network|not_json)$/.test(exact)) {
    return { code: exact, message: '暂时无法从 npm 获取插件，请稍后重试' }
  }
  if (/^plugin_update_(metadata_invalid|tarball_origin_invalid|package_too_large|integrity_mismatch|package_identity_mismatch|export_identity_mismatch|host_range_invalid|host_incompatible)$/.test(exact)) {
    return { code: exact, message: '插件包未通过完整性或兼容性校验，当前版本未更改' }
  }
  if (exact === 'plugin_update_npm_install') {
    return { code: exact, message: 'npm 安装插件依赖失败，当前版本未更改' }
  }
  return { code: 'plugin_update_failed', message: '插件更新准备失败，当前版本未更改' }
}

export async function installBuiltinNpmPackageUpdate(pluginId: string, version: string) {
  if (!pluginCatalog.some(plugin => plugin.id === pluginId)) throw new Error('plugin_update_id_invalid')
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/u.test(version)) throw new Error('plugin_update_version_invalid')
  const packageName = `@tgbotpress/plugin-${pluginId}`
  const metadataResponse = await fetch(`${registry}/${packageName.replace('/', '%2f')}/${encodeURIComponent(version)}`, { headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(15_000) }).catch(() => { throw new Error('plugin_update_metadata_network') })
  if (!metadataResponse.ok) throw new Error(`plugin_update_metadata_http_${metadataResponse.status}`)
  const metadata = await metadataResponse.json().catch(() => { throw new Error('plugin_update_metadata_not_json') }) as { name?: unknown; version?: unknown; dist?: { tarball?: unknown; integrity?: unknown } }
  if (metadata.name !== packageName || metadata.version !== version || typeof metadata.dist?.integrity !== 'string' || !metadata.dist.integrity.startsWith('sha512-')) throw new Error('plugin_update_metadata_invalid')
  const tarball = new URL(String(metadata.dist.tarball))
  if (tarball.protocol !== 'https:' || tarball.hostname !== 'registry.npmjs.org' || tarball.port || tarball.username || tarball.password) throw new Error('plugin_update_tarball_origin_invalid')
  const response = await fetch(tarball, { headers: { Accept: 'application/octet-stream' }, redirect: 'error', signal: AbortSignal.timeout(30_000) }).catch(() => { throw new Error('plugin_update_tarball_network') })
  if (!response.ok) throw new Error(`plugin_update_tarball_http_${response.status}`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.byteLength > maxPackageBytes) throw new Error('plugin_update_package_too_large')
  const digest = createHash('sha512').update(bytes).digest()
  const actualIntegrity = `sha512-${digest.toString('base64')}`
  if (actualIntegrity !== metadata.dist.integrity) throw new Error('plugin_update_integrity_mismatch')
  const versionDir = join(root(), pluginId, `${version.replaceAll('.', '_')}-${digest.toString('hex').slice(0, 24)}`)
  await mkdir(versionDir, { recursive: true })
  const archivePath = join(versionDir, 'package.tgz')
  await writeFile(archivePath, bytes)
  // Keep npm in the host app root: production NODE_OPTIONS may preload host
  // dependencies such as reflect-metadata, which are unavailable in the empty staging dir.
  try {
    // Use bounded staging and a writable cache on the plugin volume, not the container user's default home.
    const cacheDir = join(root(), '.npm-cache')
    await execFileAsync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--omit=dev', '--cache', cacheDir, '--prefix', versionDir, archivePath], { cwd: process.cwd(), timeout: 90_000 })
  } catch (error) {
    const detail = error && typeof error === 'object' && 'stderr' in error ? String(error.stderr) : ''
    if (/\b(?:EACCES|EPERM|EROFS)\b/.test(detail)) throw new Error('plugin_update_npm_storage')
    if (error && typeof error === 'object' && 'code' in error && ['EACCES','EPERM','EROFS'].includes(String(error.code))) throw error
    throw new Error('plugin_update_npm_install')
  }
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
