/** Record successful delivery independently for each recipient within the trade transaction.
 * Telegram does not offer an idempotency key; a database failure after Telegram accepts a
 * message and before the transaction commits can still cause a repeat on retry.
 */
export async function deliverTradeNotices({ client, tradeId, botRid, direction, notices, send, shouldContinue = () => true }) {
  let sent = 0
  let failed = 0
  for (const notice of notices) {
    if (!shouldContinue()) { failed++; continue }
    const key = `energy-trade-notice:${tradeId}:${direction}:${notice.chatId}`
    const receipt = await client.query('SELECT status FROM t_platform_job_outbox WHERE idempotency_key=$1', [key])
    if (receipt.rows[0]?.status === 'sent') continue
    let delivered = false
    try { delivered = await send(notice) } catch { /* leave this recipient pending */ }
    if (!delivered) { failed++; continue }
    await client.query(
      `INSERT INTO t_platform_job_outbox(task_name,idempotency_key,entity_type,entity_id,bot_rid,chat_id,message_text,status,sent_at)
       VALUES('energy-trade-notice-receipt',$1,'energy_trade',$2,$3,$4,'','sent',now())
       ON CONFLICT(idempotency_key) DO UPDATE SET status='sent',sent_at=now(),updated_at=now()`,
      [key, String(tradeId), botRid, String(notice.chatId)],
    )
    sent++
  }
  return { sent, failed }
}
