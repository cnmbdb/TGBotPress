import { groupsNpmFallback } from './groups-npm.mjs'
import { cp, copyFile, lstat, mkdir, readFile, readlink, realpath, rename, rm, symlink, unlink } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve } from 'node:path'

import { readBuiltinPluginContract } from './builtin-plugin-contract.mjs'
import { builtinPluginIds as packageIds, builtinPluginRoot } from './builtin-plugin-storage.mjs'

async function slotPaths(packageName) {
  const appRoot = await realpath(process.cwd())
  const packageEntry = resolve(appRoot, 'node_modules', ...packageName.split('/'))
  await mkdir(dirname(packageEntry), { recursive: true })
  const entryParent = await realpath(dirname(packageEntry))
  const entryCanonical = resolve(entryParent, basename(packageEntry)), entryRelative = relative(appRoot, entryCanonical)
  if (!entryRelative || entryRelative === '..' || entryRelative.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`)) throw new Error('plugin_update_slot_path_invalid')
  return { appRoot, packageEntry, entryParent }
}

async function setPackageEntry(packageName, target, version) {
  const { packageEntry, entryParent } = await slotPaths(packageName)
  let entryInfo
  try { entryInfo = await lstat(packageEntry) } catch (error) { if (error?.code !== 'ENOENT') throw error }
  if (entryInfo?.isSymbolicLink()) {
    const link = await readlink(packageEntry)
    const currentTarget = resolve(link.startsWith('/') ? link : resolve(entryParent, link))
    if (currentTarget === target) return
  } else if (entryInfo) {
    const installedPackage = JSON.parse(await readFile(join(packageEntry, 'package.json'), 'utf8'))
    if (installedPackage.name !== packageName) throw new Error('plugin_update_bundled_identity_invalid')
  }

  // Stage the new link beside node_modules and replace only that link. Never rename
  // the package directory resolved from the image: the persistent plugin volume may
  // be a different filesystem and the rename will fail with EXDEV.
  const stagedEntry = `${packageEntry}.override-${process.pid}-${Date.now()}`
  let backup
  try {
    await symlink(target, stagedEntry, 'dir')
    if (entryInfo && !entryInfo.isSymbolicLink()) {
      backup = `${packageEntry}.bundled-${version}`
      try { await lstat(backup); backup = `${backup}.${Date.now()}` } catch (error) { if (error?.code !== 'ENOENT') throw error }
      await cp(packageEntry, backup, { recursive: true, errorOnExist: true, force: false })
      await rm(packageEntry, { recursive: true, force: true })
    }
    await rename(stagedEntry, packageEntry)
  } catch (error) {
    await unlink(stagedEntry).catch(() => undefined)
    if (backup) {
      try { await lstat(packageEntry) } catch (entryError) {
        if (entryError?.code === 'ENOENT') await cp(backup, packageEntry, { recursive: true, errorOnExist: true, force: false }).catch(() => undefined)
      }
    }
    throw error
  }
}

async function preserveAndDisableMarker(markerPath) {
  const backup = `${markerPath}.disabled-${Date.now()}.bak`
  await copyFile(markerPath, backup)
  await unlink(markerPath)
  return backup
}

async function activatePluginOverride(root, pluginId) {
  const packageName = `@tgbotpress/plugin-${pluginId}`
  const markerPath = join(root, pluginId, 'active.json')
  const marker = JSON.parse(await readFile(markerPath, 'utf8'))
  if (marker.pluginId !== pluginId || marker.packageName !== packageName || typeof marker.version !== 'string' || typeof marker.installPath !== 'string') throw new Error('plugin_update_marker_invalid')
  const pluginRoot = resolve(root, pluginId)
  const packageRoot = resolve(marker.installPath, 'node_modules', ...packageName.split('/'))
  const rel = relative(pluginRoot, packageRoot)
  if (!rel || rel.startsWith('..') || resolve(pluginRoot, rel) !== packageRoot) throw new Error('plugin_update_path_invalid')
  const packageJson = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'))
  if (packageJson.name !== packageName || packageJson.version !== marker.version) throw new Error('plugin_update_package_mismatch')
  const resolvedRoot=await realpath(pluginRoot), resolvedPackage=await realpath(packageRoot)
  if(relative(resolvedRoot,resolvedPackage).startsWith('..') || resolvedPackage!==resolve(resolvedRoot,rel)) throw new Error('plugin_update_path_invalid')
  if (pluginId==='groups') await readBuiltinPluginContract(packageRoot,pluginId,marker.version,{preflight:true})
  await setPackageEntry(packageName, packageRoot, marker.version)
}

async function restoreDefaultPackage(pluginId) {
  const packageName = `@tgbotpress/plugin-${pluginId}`
  const appRoot = await realpath(process.cwd())
  if (pluginId === 'groups' && process.env.GROUPS_NPM_ONLY === '1') {
    const target = await groupsNpmFallback(builtinPluginRoot())
    const { version } = JSON.parse(await readFile(join(target, 'package.json'), 'utf8'))
    return setPackageEntry(packageName, target, version)
  }
  const bundledPackage = resolve(appRoot, 'packages', `plugin-${pluginId}`)
  const bundledManifest = JSON.parse(await readFile(join(bundledPackage, 'package.json'), 'utf8'))
  if (bundledManifest.name !== packageName) throw new Error('plugin_update_bundled_identity_invalid')
  await setPackageEntry(packageName, bundledPackage, bundledManifest.version)
}

export async function activateBuiltinPackageOverrides() {
  const root = builtinPluginRoot()
  for (const pluginId of packageIds) {
    const markerPath = join(root, pluginId, 'active.json')
    try { await lstat(markerPath) } catch (error) {
      if (pluginId === 'groups' && process.env.GROUPS_NPM_ONLY === '1') {
        if (error.code !== 'ENOENT') throw error
        await restoreDefaultPackage(pluginId)
        continue
      }
      if (error?.code !== 'ENOENT') console.warn(`Unable to read plugin override storage for ${pluginId}; keeping the bundled package`,error?.code)
      continue
    }
    try {
      await activatePluginOverride(root, pluginId)
    } catch (error) {
      console.error(`Unable to activate plugin override for ${pluginId}; restoring the default package`, error)
      await restoreDefaultPackage(pluginId)
      try {
        const backup = await preserveAndDisableMarker(markerPath)
        console.error(`Disabled invalid plugin override marker for ${pluginId}; backup saved as ${backup}`)
      } catch (backupError) {
        console.error(`Could not disable plugin override marker for ${pluginId}; bundled package remains active`, backupError)
      }
    }
  }
}
