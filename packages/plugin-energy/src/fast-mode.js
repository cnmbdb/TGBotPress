/**
 * Eligibility policy for a TRX transfer observed in an included, not-yet-final block.
 * The caller must independently establish block inclusion and the transaction result
 * using a trusted node; this module does not verify a blockchain proof.
 */
export function fastTransferDecision({ enabled, included, executionResult, txId, from, to, expectedTo, amountSun, blockId } = {}) {
  if (enabled !== true) return { eligible: false, reason: 'disabled' }
  if (included !== true || typeof blockId !== 'string' || !/^[a-f0-9]{64}$/i.test(blockId)) return { eligible: false, reason: 'not_in_block' }
  if (executionResult !== 'SUCCESS') return { eligible: false, reason: 'transaction_not_successful' }
  if (typeof txId !== 'string' || !/^[a-f0-9]{64}$/i.test(txId)) return { eligible: false, reason: 'invalid_transaction_id' }
  if (typeof from !== 'string' || !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(from) ||
      typeof to !== 'string' || !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(to) || to !== expectedTo) {
    return { eligible: false, reason: 'invalid_address' }
  }
  if ((typeof amountSun !== 'string' && !Number.isSafeInteger(amountSun)) || !/^\d{1,30}$/.test(String(amountSun)) || BigInt(amountSun) < 100_000n) {
    return { eligible: false, reason: 'invalid_amount' }
  }
  return { eligible: true, transactionId: txId.toLowerCase(), blockId: blockId.toLowerCase() }
}

/** A fast-observed transfer must never fall back to a platform without fast mode. */
export function selectFastPlatforms(platforms) {
  if (!Array.isArray(platforms)) return []
  return platforms.filter(platform => platform?.fastMode === true)
}

/** Decide which platforms can process an observed transfer before finality. */
export function fastPlatformAllowed(platform, isFastUnfinalized) {
  return !isFastUnfinalized || platform?.fast_mode_enabled === true
}

/** Fetch not-yet-finalized inbound TRX candidates, verify each against a full block,
 * then store the payment and its observation in one transaction. */
export async function scanFastTrx({ pool, request, wallets, key, now = () => new Date(), logger = console, shouldContinue = () => true }) {
  if (!key || !Array.isArray(wallets) || !wallets.length) return 0
  const { createHash } = await import('node:crypto')
  const base58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
  const address = hex => {
    if (typeof hex !== 'string' || !/^41[a-f0-9]{40}$/i.test(hex)) return null
    const data = Buffer.from(hex, 'hex')
    const check = createHash('sha256').update(createHash('sha256').update(data).digest()).digest().subarray(0,4)
    const bytes = Buffer.concat([data,check]); let n = BigInt('0x'+bytes.toString('hex')), out = ''
    while (n > 0n) { out=base58[Number(n%58n)]+out; n/=58n }
    for (const b of bytes) { if (b) break; out='1'+out }
    return out
  }
  const headers = { Accept:'application/json', 'TRON-PRO-API-KEY':key }
  const json = async (url, init={}) => {
    const response = await request(url, { ...init, redirect:'error', signal:AbortSignal.timeout(8000) })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const data = await response.json()
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('invalid provider response')
    return data
  }
  let inserted=0
  for (const wallet of wallets) {
    if (!shouldContinue()) break
    const url = new URL(`https://api.trongrid.io/v1/accounts/${encodeURIComponent(wallet.receive_wallet)}/transactions`)
    url.search = new URLSearchParams({only_to:'true',only_unconfirmed:'true',limit:'50',search_internal:'false',order_by:'block_timestamp,desc'}).toString()
    let feed
    try { feed=await json(url,{headers}) } catch (error) { logger.error('Energy fast scan failed for wallet '+wallet.rid+': '+(error instanceof Error ? error.message : 'provider error')); continue }
    if (!Array.isArray(feed.data)) { logger.error('Energy fast scan invalid feed for wallet '+wallet.rid); continue }
    if (feed.meta?.links?.next) logger.error('Energy fast scan has more than 50 pending transfers for wallet '+wallet.rid+'; remaining transfers will use confirmed processing')
    const blocks=new Map()
    for (const candidate of feed.data) {
      if (!shouldContinue()) break
      if (typeof candidate?.txID === 'string' && /^[a-f0-9]{64}$/i.test(candidate.txID)) {
        const exists=await pool.query('SELECT 1 FROM t_energy_wallet_trade_list WHERE tx_hash=$1',[candidate.txID.toLowerCase()])
        if (exists.rowCount) continue
      }
      if (!candidate || !Number.isSafeInteger(candidate.blockNumber) || candidate.blockNumber < 1 || typeof candidate.txID !== 'string' || !/^[a-f0-9]{64}$/i.test(candidate.txID)) continue
      let block=blocks.get(candidate.blockNumber)
      if (block === undefined) {
        try { block=await json('https://api.trongrid.io/wallet/getblockbynum',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({num:candidate.blockNumber})}); blocks.set(candidate.blockNumber,block) }
        catch { blocks.set(candidate.blockNumber,null); continue }
      }
      if (!block || block.block_header?.raw_data?.number !== candidate.blockNumber || !Number.isSafeInteger(block.block_header?.raw_data?.timestamp) || !Array.isArray(block.transactions)) continue
      const transaction=block.transactions.find(t=>typeof t?.txID==='string' && t.txID.toLowerCase()===candidate.txID.toLowerCase())
      const contracts=transaction?.raw_data?.contract
      if (!Array.isArray(contracts) || contracts.length !== 1 || contracts[0]?.type !== 'TransferContract') continue
      const detail=contracts[0]?.parameter?.value, from=address(detail?.owner_address), to=address(detail?.to_address)
      const decision=fastTransferDecision({enabled:true,included:true,executionResult:transaction?.ret?.[0]?.contractRet,txId:transaction?.txID,blockId:block.blockID,from,to,expectedTo:wallet.receive_wallet,amountSun:detail?.amount})
      if (!decision.eligible) continue
      const amount=BigInt(detail.amount), whole=amount/1_000_000n, fraction=(amount%1_000_000n).toString().padStart(6,'0').replace(/0+$/,'')
      const value=fraction ? `${whole}.${fraction}` : String(whole)
      const client=await pool.connect()
      try {
        await client.query('BEGIN')
        // Recheck the switch and wallet mapping in the same transaction used for insertion.
        const allowed=await client.query("SELECT 1 FROM t_energy_platform_bot b JOIN t_energy_platform p ON p.poll_group=b.poll_group WHERE b.rid=$1 AND b.status=0 AND b.receive_wallet=$2 AND p.status=0 AND p.fast_mode_enabled=true AND p.fast_mode_enabled_at <= to_timestamp($3::double precision/1000) AND (b.get_tx_time IS NULL OR b.get_tx_time <= (to_timestamp($3::double precision/1000) AT TIME ZONE 'Asia/Shanghai')) LIMIT 1 FOR SHARE OF p",[wallet.rid,wallet.receive_wallet,block.block_header.raw_data.timestamp])
        if (!allowed.rowCount) { await client.query('ROLLBACK'); continue }
        const result=await client.query("INSERT INTO t_energy_wallet_trade_list(tx_hash,transferfrom_address,transferto_address,coin_name,amount,\"timestamp\",process_status,process_time,process_comments,get_time) VALUES($1,$2,$3,'trx',$4,$5,1,$6,'快速模式：等待处理',$6) ON CONFLICT(tx_hash) DO NOTHING RETURNING rid",[decision.transactionId,from,to,value,String(block.block_header.raw_data.timestamp),now()])
        if (result.rowCount) {
          await client.query('INSERT INTO t_energy_fast_observation(trade_rid,block_number,block_id) VALUES($1,$2,$3)',[result.rows[0].rid,candidate.blockNumber,decision.blockId])
          inserted++
        }
        await client.query('COMMIT')
      } catch(error) { await client.query('ROLLBACK').catch(()=>{}); throw error } finally { client.release() }
    }
  }
  return inserted
}

/** Surface payments that were fast-dispatched but have not been observed as final.
 * This is not proof of a reorganization and never retries an energy purchase. */
export async function reportUnfinalizedFastTrades(pool, logger = console) {
  const result=await pool.query(`UPDATE t_energy_fast_observation SET unconfirmed_alerted_at=now()
    WHERE finalized_at IS NULL AND unconfirmed_alerted_at IS NULL AND observed_at < now()-interval '10 minutes'
    RETURNING trade_rid`)
  for (const row of result.rows) logger.error(`Energy fast trade ${row.trade_rid} remains unconfirmed after 10 minutes; inspect chain and supplier manually`)
  return result.rows.length
}

/** Promote fast observations only after a solidity node returns the same successful
 * transaction in the corresponding finalized block. A missing response is ambiguous. */
export async function reconcileFastTrades({ pool, request, key, logger = console, shouldContinue = () => true }) {
  if (!key) return 0
  const pending=await pool.query(`SELECT f.trade_rid,t.tx_hash FROM t_energy_fast_observation f JOIN t_energy_wallet_trade_list t ON t.rid=f.trade_rid WHERE f.finalized_at IS NULL ORDER BY f.observed_at LIMIT 20`)
  let cursor=0, finalized=0
  const rpc=async(path,body)=>{
    const response=await request('https://api.trongrid.io'+path,{method:'POST',headers:{'Content-Type':'application/json','TRON-PRO-API-KEY':key},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(8000)})
    if(!response.ok)throw new Error(`HTTP ${response.status}`)
    return response.json()
  }
  await Promise.all(Array.from({length:Math.min(5,pending.rows.length)},async()=>{
    while(cursor<pending.rows.length&&shouldContinue()){
      const row=pending.rows[cursor++]
      try{
        const info=await rpc('/walletsolidity/gettransactioninfobyid',{value:row.tx_hash})
        if(typeof info?.id!=='string'||info.id.toLowerCase()!==row.tx_hash.toLowerCase()||!Number.isSafeInteger(info.blockNumber)||info.blockNumber<1)continue
        const block=await rpc('/walletsolidity/getblockbynum',{num:info.blockNumber})
        if(block?.block_header?.raw_data?.number!==info.blockNumber||!Array.isArray(block.transactions))continue
        const transaction=block.transactions.find(t=>typeof t?.txID==='string'&&t.txID.toLowerCase()===row.tx_hash.toLowerCase())
        if(transaction?.ret?.[0]?.contractRet!=='SUCCESS')continue
        const result=await pool.query('UPDATE t_energy_fast_observation SET finalized_at=now() WHERE trade_rid=$1 AND finalized_at IS NULL',[row.trade_rid])
        finalized+=result.rowCount??0
      }catch(error){logger.error(`Energy fast finality check failed for trade ${row.trade_rid}: ${error instanceof Error?error.message:'provider error'}`)}
    }
  }))
  return finalized
}
