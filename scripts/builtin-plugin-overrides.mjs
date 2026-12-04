import { lstat, mkdir, readFile, readlink, realpath, rename, symlink, unlink } from 'node:fs/promises'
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
    let packageSlot = packageEntry
    try {
      const entryInfo = await lstat(packageEntry)
      if (entryInfo.isSymbolicLink()) {
        const target = await readlink(packageEntry)
        packageSlot = resolve(target.startsWith('/') ? target : resolve(dirname(packageEntry), target))
      }
    } catch (error) { if (error?.code !== 'ENOENT') throw error }
    const slotCanonical = resolve(await realpath(dirname(packageSlot)), basename(packageSlot))
    const slotRelative = relative(await realpath(process.cwd()), slotCanonical)
    if (!slotRelative || slotRelative === '..' || slotRelative.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`)) throw new Error('plugin_update_slot_path_invalid')
    try {
      const bundledPackage = JSON.parse(await readFile(join(packageSlot, 'package.json'), 'utf8'))
      if (bundledPackage.name !== packageName) throw new Error('plugin_update_bundled_identity_invalid')
    } catch (error) { if ((error).code !== 'ENOENT') throw error }
    await mkdir(resolve(packageSlot, '..'), { recursive: true })
    try {
      const slotInfo = await lstat(packageSlot)
      if (slotInfo.isSymbolicLink()) await unlink(packageSlot)
      else {
        const backup = `${packageSlot}.bundled-${marker.version}`
        try { await lstat(backup); await rename(backup, `${backup}.${Date.now()}`) } catch (error) { if (error?.code !== 'ENOENT') throw error }
        await rename(packageSlot, backup)
      }
    } catch (error) { if (error?.code !== 'ENOENT') throw error }
    await symlink(packageRoot, packageSlot, 'dir')
  }
}
