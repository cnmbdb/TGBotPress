import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fastTransferDecision, selectFastPlatforms } from '../src/fast-mode.js'

const tx = { enabled:true, included:true, executionResult:'SUCCESS', txId:'A'.repeat(64), blockId:'B'.repeat(64), from:'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb', to:'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb', expectedTo:'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb', amountSun:'1000000' }
test('fast mode requires explicit opt-in, inclusion and a successful transfer', () => {
  assert.deepEqual(fastTransferDecision(tx), {eligible:true, transactionId:'a'.repeat(64), blockId:'b'.repeat(64)})
  for (const changed of [{enabled:false},{enabled:undefined},{included:false},{blockId:'bad'},{executionResult:'REVERT'},{executionResult:undefined},{txId:'bad'},{to:'invalid'},{amountSun:'0'},{amountSun:'1e6'}]) {
    assert.equal(fastTransferDecision({...tx,...changed}).eligible,false)
  }
})
test('unconfirmed transfers cannot route through opted-out platforms', () => {
  assert.deepEqual(selectFastPlatforms([{id:1,fastMode:false},{id:2,fastMode:true},{id:3},{id:4,fastMode:'true'}]),[{id:2,fastMode:true}])
})

test('confirmed transfers can use normal platforms while fast transfers cannot', async () => {
  const {fastPlatformAllowed} = await import('../src/fast-mode.js')
  assert.equal(fastPlatformAllowed({fast_mode_enabled:false}, true), false)
  assert.equal(fastPlatformAllowed({fast_mode_enabled:true}, true), true)
  assert.equal(fastPlatformAllowed({fast_mode_enabled:false}, false), true)
})

test('scanner accepts only successful transactions verified inside their block and inserts atomically', async () => {
  const {scanFastTrx} = await import('../src/fast-mode.js')
  const zeroHex='41'+'00'.repeat(20), wallet=tx.to, hash='c'.repeat(64), blockId='d'.repeat(64)
  const data={txID:hash,ret:[{contractRet:'SUCCESS'}],raw_data:{contract:[{type:'TransferContract',parameter:{value:{owner_address:zeroHex,to_address:zeroHex,amount:1000000}}}]}}
  const block={blockID:blockId,block_header:{raw_data:{number:123,timestamp:1798000000000}},transactions:[data]}
  const statements=[]
  const client={async query(sql) {statements.push(sql); if(sql.startsWith('SELECT 1 FROM t_energy_platform_bot')) return {rowCount:1,rows:[{}]};if(sql.startsWith('INSERT INTO t_energy_wallet_trade_list'))return {rowCount:1,rows:[{rid:17}]};return {rowCount:1,rows:[]}},release(){statements.push('release')}}
  const pool={async connect(){return client},async query(){return {rowCount:0,rows:[]}}}
  const request=async url => new Response(JSON.stringify(String(url).includes('/getblockbynum')?block:{data:[{txID:hash,blockNumber:123}]}))
  assert.equal(await scanFastTrx({pool,request,wallets:[{rid:1,receive_wallet:wallet}],key:'fixture',logger:{error(){}}}),1)
  assert.ok(statements.some(s=>s.startsWith('INSERT INTO t_energy_fast_observation')))
  assert.ok(statements.indexOf('COMMIT')>statements.findIndex(s=>s.startsWith('INSERT INTO t_energy_fast_observation')))
  statements.length=0
  block.transactions[0].ret[0].contractRet='REVERT'
  assert.equal(await scanFastTrx({pool,request,wallets:[{rid:1,receive_wallet:wallet}],key:'fixture',logger:{error(){}}}),0)
  assert.deepEqual(statements,[])
  block.transactions=[]
  assert.equal(await scanFastTrx({pool,request,wallets:[{rid:1,receive_wallet:wallet}],key:'fixture',logger:{error(){}}}),0)
})

test('finality promotion requires matching transaction in successful finalized block', async () => {
  const {reconcileFastTrades}=await import('../src/fast-mode.js')
  let saved=0, block={block_header:{raw_data:{number:17}},transactions:[]}
  const pool={async query(sql){if(sql.startsWith('SELECT'))return {rows:[{trade_rid:1,tx_hash:'a'.repeat(64)}]};saved++;return {rowCount:1,rows:[]}}}
  const request=async url=>Response.json(String(url).includes('gettransactioninfobyid')?{id:'a'.repeat(64),blockNumber:17}:block)
  assert.equal(await reconcileFastTrades({pool,request,key:'fixture',logger:{error(){}}}),0)
  block.transactions=[{txID:'a'.repeat(64),ret:[{contractRet:'REVERT'}]}]
  assert.equal(await reconcileFastTrades({pool,request,key:'fixture',logger:{error(){}}}),0)
  block.transactions[0].ret[0].contractRet='SUCCESS'
  assert.equal(await reconcileFastTrades({pool,request,key:'fixture',logger:{error(){}}}),1)
  assert.equal(saved,1)
})
