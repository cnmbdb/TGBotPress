import { createHash } from 'node:crypto'
import { readFile, realpath } from 'node:fs/promises'
import { join, relative } from 'node:path'

export async function applyBuiltinPluginMigrations({pool,pluginId,packageRoot,migrations}) {
  if(migrations===undefined)return
  if(!Array.isArray(migrations) || migrations.length>100 ||
    migrations.some(name=>typeof name!=='string'|| !/^[0-9]{3}-[a-z0-9-]+\.sql$/.test(name)) ||
    new Set(migrations).size!==migrations.length)throw new Error('plugin_update_migration_manifest')
  if(!migrations.length)return
  const root=await realpath(packageRoot)
  const files=[]
  for(const name of [...migrations].sort()){
    const path=await realpath(join(root,'migrations',name))
    if(relative(root,path)!==`migrations/${name}`)throw new Error('plugin_update_migration_path')
    const sql=await readFile(path,'utf8')
    if(!sql.trim() || sql.length>512_000 || /^\s*(BEGIN|COMMIT|ROLLBACK|START TRANSACTION)\s*;/im.test(sql))throw new Error('plugin_update_migration_format')
    files.push({name,sql,checksum:createHash('sha256').update(sql).digest('hex')})
  }
  const client=await pool.connect()
  try{
    await client.query('BEGIN')
    await client.query("SET LOCAL lock_timeout='5s'")
    await client.query("SET LOCAL statement_timeout='45s'")
    await client.query("SELECT pg_advisory_xact_lock(hashtext('tgbotpress:builtin-plugin-migration-ledger'))")
    await client.query(`CREATE TABLE IF NOT EXISTS t_platform_builtin_plugin_migration(
      plugin_id text NOT NULL, migration_id text NOT NULL, checksum char(64) NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(plugin_id,migration_id))`)
    for(const {name,sql,checksum} of files){
      const prior=(await client.query('SELECT checksum FROM t_platform_builtin_plugin_migration WHERE plugin_id=$1 AND migration_id=$2',[pluginId,name])).rows[0]
      if(prior){if(prior.checksum!==checksum)throw new Error('plugin_update_migration_checksum');continue}
      await client.query(sql)
      await client.query('INSERT INTO t_platform_builtin_plugin_migration(plugin_id,migration_id,checksum) VALUES($1,$2,$3)',[pluginId,name,checksum])
    }
    await client.query('COMMIT')
  }catch(error){await client.query('ROLLBACK').catch(()=>undefined);throw error}finally{client.release()}
}
