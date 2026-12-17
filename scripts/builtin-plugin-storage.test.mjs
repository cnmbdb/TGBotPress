import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdir,mkdtemp,realpath,rm,symlink,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {builtinPluginRoot,prepareBuiltinPluginStorage} from './builtin-plugin-storage.mjs'

test('persistent mount owns the plugin location without touching media or following symlinks',async()=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'plugin-storage-')))
 try{
  const volume=join(root,'media')
  await mkdir(volume,{mode:0o755})
  const env={MEDIA_STORAGE_ROOT:join(root,'other'),RAILWAY_VOLUME_MOUNT_PATH:volume}
  assert.equal(builtinPluginRoot(env),join(volume,'plugin-overrides'))
  assert.equal(await prepareBuiltinPluginStorage({env,uid:process.getuid(),gid:process.getgid()}),join(volume,'plugin-overrides'))
  assert.equal((await stat(volume)).mode&0o777,0o755)
  assert.equal((await stat(join(volume,'plugin-overrides/groups'))).mode&0o777,0o750)
  const outside=join(root,'outside');await mkdir(outside,{mode:0o700})
  await rm(join(volume,'plugin-overrides/groups'),{recursive:true})
  await symlink(outside,join(volume,'plugin-overrides/groups'))
  await assert.rejects(prepareBuiltinPluginStorage({env,uid:process.getuid(),gid:process.getgid()}),/symlink/)
  assert.equal((await stat(outside)).mode&0o777,0o700)
 } finally{await rm(root,{recursive:true,force:true})}
})
