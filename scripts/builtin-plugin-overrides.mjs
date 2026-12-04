import { cp, lstat, mkdir, readFile, readlink, realpath, rename, rm, symlink, unlink } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve } from 'node:path'

export async function activateBuiltinPackageOverrides() {
  const root = resolve(process.env.PLATFORM_PLUGIN_DIR || join(process.env.MEDIA_STORAGE_ROOT || process.cwd(), 'plugin-overrides'))
  const packageIds = ['groups', 'transit', 'energy', 'premium', 'monitor', 'collection', 'shop', 'cloneproxy']
  for (const pluginId of packageIds) {
    const packageName = `@tgbotpress/plugin-${pluginId}`
    let marker
    try { marker = JSON.parse(await readFile(join(root, pluginId, 'active.json'), 'utf8')) }
    catch (error) { if (error?.code === 'ENOENT') continue; throw error }
    if (marker.pluginId !== pluginId || marker.packageName !== packageName || typeof marker.version !== 'string' || typeof marker.installPath !== 'string') throw new Error('plugin_update_marker_invalid')
    const pluginRoot = resolve(root, pluginId)
    const packageRoot = resolve(marker.installPath, 'node_modules', ...packageName.split('/'))
    const rel = relative(pluginRoot, packageRoot)
    if (!rel || rel.startsWith('..') || resolve(pluginRoot, rel) !== packageRoot) throw new Error('plugin_update_path_invalid')
    const packageJson = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'))
    if (packageJson.name !== packageName || packageJson.version !== marker.version) throw new Error('plugin_update_package_mismatch')
    const packageEntry = resolve(process.cwd(), 'node_modules', ...packageName.split('/'))
    await mkdir(dirname(packageEntry), { recursive: true })
    const appRoot = await realpath(process.cwd()), entryParent = await realpath(dirname(packageEntry))
    const entryCanonical = resolve(entryParent, basename(packageEntry)), entryRelative = relative(appRoot, entryCanonical)
    if (!entryRelative || entryRelative === '..' || entryRelative.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`)) throw new Error('plugin_update_slot_path_invalid')

    let entryInfo
    try { entryInfo = await lstat(packageEntry) } catch (error) { if (error?.code !== 'ENOENT') throw error }
    if (entryInfo?.isSymbolicLink()) {
      const target = await readlink(packageEntry)
      const currentTarget = resolve(target.startsWith('/') ? target : resolve(entryParent, target))
      if (currentTarget === packageRoot) continue
    } else if (entryInfo) {
      const installedPackage = JSON.parse(await readFile(join(packageEntry, 'package.json'), 'utf8'))
      if (installedPackage.name !== packageName) throw new Error('plugin_update_bundled_identity_invalid')
    }

    // Replace the node_modules link itself. Renaming its resolved target can cross
    // from the image filesystem to a mounted volume and fail with EXDEV on Railway.
    const stagedEntry = `${packageEntry}.override-${process.pid}-${Date.now()}`
    let backup
    try {
      await symlink(packageRoot, stagedEntry, 'dir')
      if (entryInfo && !entryInfo.isSymbolicLink()) {
        backup = `${packageEntry}.bundled-${marker.version}`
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
}
