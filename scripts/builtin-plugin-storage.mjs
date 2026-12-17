import { constants } from 'node:fs'
import { mkdir, open, realpath } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const builtinPluginIds = ['groups','transit','energy','premium','monitor','collection','shop','cloneproxy']
export const builtinPluginRoot = (env=process.env,cwd=process.cwd()) =>
  resolve(env.PLATFORM_PLUGIN_DIR || join(env.RAILWAY_VOLUME_MOUNT_PATH || env.MEDIA_STORAGE_ROOT || cwd,'plugin-overrides'))

function strictlyInside(parent, child) {
  const rel=relative(parent,child)
  return rel!=='' && rel!=='..' && !rel.startsWith('../') && resolve(parent,rel)===child
}

async function ensureDirectory(path, uid, gid) {
  await mkdir(path,{mode:0o750}).catch(error=>{if(error?.code!=='EEXIST')throw error})
  // Do not follow an existing override/cache symlink during root bootstrap.
  if (await realpath(path) !== path) throw new Error('plugin_storage_symlink')
  const handle=await open(path,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW)
  try {
    await handle.chown(uid,gid)
    await handle.chmod(0o750)
  } finally { await handle.close() }
}

export async function prepareBuiltinPluginStorage({env=process.env,cwd=process.cwd(),uid=1000,gid=1000}={}) {
  const path=builtinPluginRoot(env,cwd)
  const parent=resolve(env.RAILWAY_VOLUME_MOUNT_PATH || env.MEDIA_STORAGE_ROOT || cwd)
  if (!strictlyInside(parent,path) || await realpath(parent)!==parent) throw new Error('plugin_storage_outside_approved_root')
  // Only initialize the dedicated plugin tree. Never chown the attached
  // volume itself, the media tree, or any existing plugin install recursively.
  const segments=relative(parent,path).split('/')
  let current=parent
  for (const part of segments.slice(0,-1)) {
    current=join(current,part)
    await mkdir(current,{mode:0o755}).catch(error=>{if(error?.code!=='EEXIST')throw error})
    if(await realpath(current)!==current)throw new Error('plugin_storage_symlink')
  }
  await ensureDirectory(path,uid,gid)
  for(const id of [...builtinPluginIds,'.npm-cache']) await ensureDirectory(join(path,id),uid,gid)
  return path
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try { await prepareBuiltinPluginStorage({uid:Number(process.argv[2]),gid:Number(process.argv[3])}) }
  catch(error) { console.warn('Built-in plugin storage could not be initialized', error?.code || error?.message) }
}
