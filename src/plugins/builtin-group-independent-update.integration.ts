import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { activateBuiltinPackageOverrides } from '../../scripts/builtin-plugin-overrides.mjs'
import { applyBuiltinPluginMigrations } from '../../scripts/builtin-plugin-migrations.mjs'
import { prepareBuiltinPluginStorage } from '../../scripts/builtin-plugin-storage.mjs'

const dbUrl = new URL(process.env.TG_GROUP_UPDATE_TEST_DB_URL ?? 'postgres://invalid')
if (dbUrl.hostname !== '127.0.0.1' || !dbUrl.username.startsWith('tg_moderation_test_') || !dbUrl.pathname.startsWith('/tg_moderation_test_')) throw new Error('Requires an isolated loopback PostgreSQL test database')
Object.assign(process.env,{DB_HOST:dbUrl.hostname,PLATFORM_DB_HOST:dbUrl.hostname,DB_PORT:dbUrl.port,DB_DATABASE:dbUrl.pathname.slice(1),DB_USERNAME:dbUrl.username,DB_PASSWORD:dbUrl.password})
const pool=new pg.Pool({connectionString:dbUrl.href})
const repo=fileURLToPath(new URL('../../',import.meta.url))
const {installBuiltinNpmPackageUpdate,loadedBuiltinPluginVersion}=await import('./builtin-package-update.server')
const {db}=await import('../server/db.server')
const name='@tgbotpress/plugin-groups'
function digest(bytes: Uint8Array) { return 'sha512-'+createHash('sha512').update(bytes).digest('base64') }

test('upgrades the group worker, game and admin UI on an unchanged host and preserves the last good version on migration failure',async (t)=>{
  const cwd=process.cwd(), root=await realpath(await mkdtemp(join(tmpdir(),'tgbot-group-update-'))), app=join(root,'app'), mount=join(root,'volume')
  const candidate=join(root,'candidate'), broken=join(root,'broken')
  const appSlot=join(app,'node_modules',name)
  let staged:string|undefined
  try{
    await pool.query('CREATE TABLE t_telegram_verification(rid bigserial PRIMARY KEY,bot_rid int,chat_id bigint,user_id bigint,verification_type text,status text)')
    await mkdir(mount);await mkdir(join(app,'node_modules/@tgbotpress'),{recursive:true})
    await cp(join(repo,'packages/plugin-groups'),join(app,'packages/plugin-groups'),{recursive:true})
    for(const peer of ['@tgbotpress/plugin-sdk','zod','react','@tanstack/react-query','lucide-react']) {
      const link=join(app,'node_modules',peer)
      await mkdir(join(link,'..'),{recursive:true})
      await symlink(join(repo,'node_modules',peer),link,'dir')
    }
    await symlink(join(app,'packages/plugin-groups'),appSlot,'dir')
    process.chdir(app)
    process.env.RAILWAY_VOLUME_MOUNT_PATH=mount
    process.env.MEDIA_STORAGE_ROOT=join(root,'unused-media-root')
    const ep=await prepareBuiltinPluginStorage({cwd:app,uid:process.getuid!(),gid:process.getgid!()})
    assert.equal(ep,join(mount,'plugin-overrides'))
    const marker=join(ep,'groups','active.json')
    async function pack(dir:string,version:string,sql:string) {
      await cp(join(repo,'packages/plugin-groups'),dir,{recursive:true})
      const versioned=join(dir,'package.json'),data=JSON.parse(await readFile(versioned,'utf8')), old=data.version
      data.version=version
      await writeFile(versioned,JSON.stringify(data))
      const index=join(dir,'src/index.js')
      const entry=(await readFile(index,'utf8')).replace(`version: '${old}'`,`version: '${version}'`).replace("'002-join-admission-release.sql'","'002-join-admission-release.sql','003-upgrade-fixture.sql'")
      await writeFile(index,entry)
      await writeFile(join(dir,'migrations/003-upgrade-fixture.sql'),sql)
      for(const file of ['assets/admin/groups.mjs','assets/verification/playcaptcha.js','src/join-runtime.js']){
        const path=join(dir,file)
        await writeFile(path,(await readFile(path,'utf8'))+`\n// Independent version ${version}\n`)
      }
      const packed=JSON.parse(execFileSync('npm',['pack','--ignore-scripts','--json','--pack-destination',root,dir],{encoding:'utf8'}))[0]
      return readFile(join(root,packed.filename))
    }
    const v0=await loadedBuiltinPluginVersion('groups')
    assert.ok(v0)
    const [major,minor,patch]=v0.split('.').map(Number)
    const v1=`${major}.${minor}.${patch+1}`, v2=`${major}.${minor}.${patch+2}`
    const pkg1=await pack(candidate,v1,'CREATE TABLE t_groups_upgrade_fixture (n integer);')
    const pkg2=await pack(broken,v2,'CREATE TABLE t_groups_should_rollback (n integer);\nSELECT missing_from_fixture;')
    t.mock.method(globalThis,'fetch',async(input:URL|string|Request)=>{
      const url=String(input), version=url.endsWith(v1)||url.includes(v1+'.tgz')?v1:v2, pkg=version===v1?pkg1:pkg2
      if(url.endsWith('.tgz')) return new Response(new Uint8Array(pkg))
      return Response.json({name,version,dist:{tarball:`https://registry.npmjs.org/mock/${version}.tgz`,integrity:digest(pkg)}})
    })
    const stagedUpdate=await installBuiltinNpmPackageUpdate('groups',v1)
    staged=stagedUpdate.installPath
    assert.ok(staged.startsWith(ep))
    assert.equal(await loadedBuiltinPluginVersion('groups'),v0)
    await activateBuiltinPackageOverrides()
    assert.equal(await loadedBuiltinPluginVersion('groups'),v1)
    for(const file of ['assets/admin/groups.mjs','assets/verification/playcaptcha.js','src/join-runtime.js']){
      assert.ok((await readFile(join(appSlot,file),'utf8')).includes('Independent version '+v1))
    }
    await unlink(appSlot);await symlink(join(app,'packages/plugin-groups'),appSlot,'dir')
    assert.equal(await loadedBuiltinPluginVersion('groups'),v0)
    await activateBuiltinPackageOverrides()
    assert.equal(await loadedBuiltinPluginVersion('groups'),v1)
    const before=await readFile(marker,'utf8')
    await assert.rejects(installBuiltinNpmPackageUpdate('groups',v2),/plugin_update_migration_failed/)
    assert.equal(await readFile(marker,'utf8'),before)
    assert.equal(await loadedBuiltinPluginVersion('groups'),v1)
    assert.deepEqual((await pool.query("SELECT to_regclass('t_groups_upgrade_fixture')::text AS applied, to_regclass('t_groups_should_rollback')::text AS rolled_back")).rows[0],{applied:'t_groups_upgrade_fixture',rolled_back:null})
    const l=await pool.query("SELECT count(*)::int AS total FROM t_platform_builtin_plugin_migration")
    assert.equal(l.rows[0].total,3)
    await applyBuiltinPluginMigrations({pool,pluginId:'groups',packageRoot:join(staged,'node_modules',name),migrations:['001-join-event-identity.sql','002-join-admission-release.sql','003-upgrade-fixture.sql']})
    assert.equal((await pool.query("SELECT count(*)::int AS total FROM t_platform_builtin_plugin_migration")).rows[0].total,3)
  }finally{
    process.chdir(cwd)
    delete process.env.RAILWAY_VOLUME_MOUNT_PATH
    delete process.env.MEDIA_STORAGE_ROOT
    await rm(root,{recursive:true,force:true})
    await pool.end()
    await db.end()
  }
})
