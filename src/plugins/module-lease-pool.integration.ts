import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { Pool } from 'pg'
import { runPluginTaskWithLease } from './module-lifecycle.server'

const connectionString = process.env.LEASE_TEST_DATABASE_URL

test('leased work and cleanup share a real size-one PostgreSQL pool', { skip: !connectionString }, async () => {
  const url = new URL(connectionString!)
  assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname))
  assert.equal(url.pathname, '/lease_test')
  const schema = `lease_${randomUUID().replaceAll('-', '')}`
  const admin = new Pool({connectionString})
  await admin.query(`CREATE SCHEMA "${schema}"`)
  const pool = new Pool({connectionString, max: 1, connectionTimeoutMillis: 300, options: `-c search_path=${schema}`})
  try {
    await pool.query('CREATE TABLE t_platform_plugin_lifecycle(plugin_id text primary key,state text not null)')
    await pool.query('CREATE TABLE t_platform_plugin_execution(plugin_id text,task_name text,owner text,lease_until timestamptz, primary key(plugin_id,task_name))')
    const result = await runPluginTaskWithLease('energy', 'energyOrder', [], async () => {
      const duplicate = await runPluginTaskWithLease('energy', 'energyOrder', [], async () => assert.fail('duplicate ran'), pool)
      assert.deepEqual(duplicate, {skipped: true, reason: 'plugin_task_already_running'})
      return (await pool.query('SELECT 42 AS value')).rows[0].value
    }, pool)
    assert.equal(result, 42)
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM t_platform_plugin_execution')).rows[0].n, 0)
  } finally {
    await pool.end()
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`)
    await admin.end()
  }
})
