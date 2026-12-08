import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { Pool } from 'pg'
import { scanFastTrx } from '@tgbotpress/plugin-energy/fast-mode.js'
import { syncEnergyWalletTrades } from './energy-wallet-trades-poll.server'

const url=process.env.FAST_ENERGY_TEST_DATABASE_URL
const wallet='T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb', hex='41'+'00'.repeat(20), txid='c'.repeat(64)
test('fast observations are atomic, deduplicated and promoted when final', {skip:!url}, async()=>{
 const parsed=new URL(url!);assert.ok(['127.0.0.1','localhost'].includes(parsed.hostname));assert.equal(parsed.pathname,'/fast_test')
 const schema='fast_'+randomUUID().replaceAll('-','');const admin=new Pool({connectionString:url});await admin.query('CREATE SCHEMA '+schema)
 const pool=new Pool({connectionString:url,options:'-c search_path='+schema,max:5});const now=Date.now()
 const txn={txID:txid,ret:[{contractRet:'SUCCESS'}],raw_data:{timestamp:now,contract:[{type:'TransferContract',parameter:{value:{owner_address:hex,to_address:hex,amount:1000000}}}]}}
 const block={blockID:'d'.repeat(64),block_header:{raw_data:{number:123,timestamp:now}},transactions:[txn]}
 const request=async (input:string|URL)=>{const u=new URL(String(input));if(u.pathname==='/wallet/getblockbynum')return Response.json(block);if(u.pathname.endsWith('/trc20'))return Response.json({data:[]});if(u.searchParams.get('only_unconfirmed')==='true')return Response.json({data:[{txID:txid,blockNumber:123}]});return Response.json({data:[txn]})}
 try{
  await pool.query(`CREATE TABLE t_energy_platform(rid serial PRIMARY KEY,poll_group text,status integer,fast_mode_enabled boolean default false,fast_mode_enabled_at timestamptz);
   CREATE TABLE t_energy_platform_bot(rid serial PRIMARY KEY,poll_group text,receive_wallet text,status integer,get_tx_time timestamp);
   CREATE TABLE t_sys_config(rid serial PRIMARY KEY,config_key text,config_val text);
   CREATE TABLE t_energy_wallet_trade_list(rid serial PRIMARY KEY,tx_hash text UNIQUE,transferfrom_address text,transferto_address text,coin_name text,amount text,"timestamp" text,process_status integer,process_time timestamp,process_comments text,get_time timestamp);
   CREATE TABLE t_energy_fast_observation(trade_rid bigint PRIMARY KEY,block_number bigint,block_id text,observed_at timestamptz DEFAULT now(),finalized_at timestamptz,unconfirmed_alerted_at timestamptz);
   INSERT INTO t_energy_platform(poll_group,status,fast_mode_enabled,fast_mode_enabled_at) VALUES('A',0,true,now()-interval '1 hour');
   INSERT INTO t_energy_platform_bot(poll_group,receive_wallet,status) VALUES('A','${wallet}',0);
   INSERT INTO t_sys_config(config_key,config_val) VALUES('trongrid_api_keys','{"keys":"fixture"}')`)
  const options={pool,request,wallets:[{rid:1,receive_wallet:wallet}],key:'fixture',logger:{error(){}}}
  assert.equal(await scanFastTrx(options),1)
  assert.equal(await scanFastTrx(options),0)
  assert.equal((await pool.query('SELECT count(*)::int n FROM t_energy_wallet_trade_list')).rows[0].n,1)
  assert.equal((await pool.query('SELECT finalized_at FROM t_energy_fast_observation')).rows[0].finalized_at,null)
  await syncEnergyWalletTrades({pool,request,enabled:true,logger:{error(){}}})
  assert.ok((await pool.query('SELECT finalized_at FROM t_energy_fast_observation')).rows[0].finalized_at)
  assert.equal((await pool.query('SELECT count(*)::int n FROM t_energy_wallet_trade_list')).rows[0].n,1)
 }finally{await pool.end();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end()}
})
