import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { builtinPluginRoot } from '../../scripts/builtin-plugin-storage.mjs'
import { readBuiltinPluginContract } from '../../scripts/builtin-plugin-contract.mjs'
import { applyBuiltinPluginMigrations } from '../../scripts/builtin-plugin-migrations.mjs'
import { db } from '../server/db.server'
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
  if (/^plugin_update_(runtime_contract|peer_unavailable)$/.test(exact)) return {code:exact,message:'插件不符合当前宿主的运行接口，当前版本未更改'}
  if (/^plugin_update_migration/.test(exact)) return {code:exact,message:'插件的数据库升级未通过，当前版本未更改'}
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
  const root=builtinPluginRoot()
  const pluginRoot=join(root,pluginId)
  await mkdir(pluginRoot,{recursive:true,mode:0o750})
  await mkdir(join(root,'.npm-cache'),{recursive:true,mode:0o750})
  const canonical=await realpath(root)
  if(await realpath(pluginRoot)!==join(canonical,pluginId) || await realpath(join(root,'.npm-cache'))!==join(canonical,'.npm-cache')) throw new Error('plugin_update_runtime_contract')
  const versionDir=await mkdtemp(join(pluginRoot,`${version.replaceAll('.', '_')}-${digest.toString('hex').slice(0,12)}-`))
  const archivePath=join(versionDir,'package.tgz')
  let markerTemp: string|undefined
  let installed=false
  try {
    await writeFile(archivePath,bytes,{flag:'wx',mode:0o600})
    try {
      const args=['install','--ignore-scripts','--no-audit','--no-fund','--omit=dev','--cache',join(root,'.npm-cache'),'--prefix',versionDir]
      if(pluginId==='groups')args.push('--legacy-peer-deps')
      await execFileAsync('npm',[...args,archivePath],{cwd:process.cwd(),timeout:90_000})
    } catch(error) {
      const detail=error&&typeof error==='object'&&'stderr'in error?String(error.stderr):''
      if(/\b(?:EACCES|EPERM|EROFS)\b/.test(detail))throw new Error('plugin_update_npm_storage')
      if(error&&typeof error==='object'&&'code'in error&&['EACCES','EPERM','EROFS'].includes(String(error.code)))throw error
      throw new Error('plugin_update_npm_install')
    }
    const packageRoot=join(versionDir,'node_modules',...packageName.split('/'))
    if(pluginId==='groups') {
      // Share the host's React and other peers, or web/worker could see different singletons.
      const pkg=JSON.parse(await readFile(join(packageRoot,'package.json'),'utf8')) as {peerDependencies?:Record<string,string>}
      const peers=new Set(['@tgbotpress/plugin-sdk','zod','react','@tanstack/react-query','lucide-react'])
      for(const peer of Object.keys(pkg.peerDependencies??{})) {
        if(!peers.has(peer))throw new Error('plugin_update_peer_unavailable')
        const from=join(process.cwd(),'node_modules',...peer.split('/'))
        const to=join(versionDir,'node_modules',...peer.split('/'))
        const m=JSON.parse(await readFile(join(from,'package.json'),'utf8').catch(()=>{throw new Error('plugin_update_peer_unavailable')}))
        if(m.name!==peer)throw new Error('plugin_update_peer_unavailable')
        const existing=await lstat(to).catch(error=>{if(error?.code!=='ENOENT')throw error;return null})
        if(existing)throw new Error('plugin_update_peer_unavailable')
        await mkdir(dirname(to),{recursive:true})
        await symlink(from,to,'dir')
      }
    }
    const {manifest}=await readBuiltinPluginContract(packageRoot,pluginId,version,{preflight:true})
    try { await applyBuiltinPluginMigrations({pool:db,pluginId,packageRoot,migrations:manifest.migrations}) }
    catch { throw new Error('plugin_update_migration_failed') }
    const markerPath=join(pluginRoot,'active.json')
    markerTemp=`${markerPath}.${randomUUID()}.tmp`
    await writeFile(markerTemp,JSON.stringify({pluginId,packageName,version,installPath:versionDir}),{flag:'wx',mode:0o600})
    await rename(markerTemp,markerPath)
    installed=true
    return {pluginId,packageName,version,installPath:versionDir}
  } finally {
    if(!installed) {
      if(markerTemp)await rm(markerTemp,{force:true}).catch(()=>undefined)
      await rm(versionDir,{recursive:true,force:true}).catch(()=>undefined)
    }
  }
}
