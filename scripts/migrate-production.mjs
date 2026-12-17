import pg from 'pg'
import { readdir, readFile, realpath } from 'node:fs/promises'
import { resolve } from 'node:path'
import { applyBuiltinPluginMigrations } from './builtin-plugin-migrations.mjs'
import { readBuiltinPluginContract } from './builtin-plugin-contract.mjs'
import { waitForLegacySchema } from './migration-readiness.mjs'
import { ensureEmptyTemplateTablesSeeded, initializeEmptyLegacyDatabase } from './legacy-db-initializer.mjs'
const pool = new pg.Pool({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 5432), database: process.env.DB_DATABASE, user: process.env.DB_USERNAME, password: process.env.DB_PASSWORD, options: '-c timezone=Asia/Shanghai', max: 1 })
try {
 const initialized = await initializeEmptyLegacyDatabase(pool)
 if (initialized.initialized) console.log('Initialized clean legacy database schema and safe bootstrap records.')
 await waitForLegacySchema(pool)
 const templatesImported = await ensureEmptyTemplateTablesSeeded(pool)
 if (templatesImported && !initialized.initialized) console.log('Imported safe Telegram templates into empty legacy template tables.')
 const files = (await readdir(new URL('../migrations/', import.meta.url))).filter(file => file.endsWith('.sql')).sort()
 for (const file of files) await pool.query(await readFile(new URL('../migrations/' + file, import.meta.url), 'utf8'))
 const packageRoot=await realpath(resolve(process.cwd(),'node_modules/@tgbotpress/plugin-groups'))
 const groupPackage=JSON.parse(await readFile(resolve(packageRoot,'package.json'),'utf8'))
 const {manifest}=await readBuiltinPluginContract(packageRoot,'groups',groupPackage.version)
 await applyBuiltinPluginMigrations({pool,pluginId:'groups',packageRoot,migrations:manifest.migrations})
 console.log('Platform schema ready (additive migrations only).')
} finally { await pool.end() }
