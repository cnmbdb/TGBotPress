import { readFile } from 'node:fs/promises'
import { manifest } from './index.js'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { Pool } from 'pg'
export type VerificationHost = {
 db: Pick<Pool, 'query' | 'connect'>
 cookie: (name: string, value: string, maxAge: number) => string
 cookies: (request: Request) => Record<string, string>
 digest: (value: string) => string
 equalTokens: (left: string, right: string) => boolean
 isToken: (value: unknown) => value is string
 sendVerifiedJoinNotification: (...args: any[]) => Promise<any>
}
export type PublicVerification = {
 origin: () => string | undefined
 path: string
 siteKey: () => string | undefined
 verify: (request: Request, tokenHash: string) => Promise<boolean>
}
const CLAW_TOYS = ['duck','bear','panda','bunny','dino','penguin','fox','frog','whale','cat','puppy','unicorn']
export const joinClawTarget = (tokenHash: string) => CLAW_TOYS[Number.parseInt(tokenHash.slice(0, 8), 16) % CLAW_TOYS.length]

export function isSignedTelegramUser(initData: unknown, botToken: string, userId: string, now = Math.floor(Date.now() / 1000)) {
  if (typeof initData !== 'string' || !initData || initData.length > 7680) return false
  try {
    const params = new URLSearchParams(initData)
    const entries = Array.from(params)
    if (new Set(entries.map(([k]) => k)).size !== entries.length) return false
    const hash = params.get('hash')
    if (!hash || !/^[a-f0-9]{64}$/.test(hash)) return false
    const auth = params.get('auth_date')
    if (!auth || !/^\d{9,12}$/.test(auth) || Number(auth) < now - 900 || Number(auth) > now + 30) return false
    const user = JSON.parse(params.get('user') || 'null')
    if (!Number.isSafeInteger(user?.id) || user.id <= 0 || String(user.id) !== userId) return false
    const signed = entries.filter(([k]) => k !== 'hash').sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,v]) => k + '=' + v).join('\n')
    const key = createHmac('sha256', 'WebAppData').update(botToken).digest()
    const expected = createHmac('sha256', key).update(signed).digest()
    return timingSafeEqual(expected, Buffer.from(hash, 'hex'))
  } catch { return false }
}
const isJoin = (type: string) => type === 'join_member' || type === 'join_request'
async function readJoinProof(request: Request): Promise<{initData?: unknown; toy?: unknown} | null> {
  if (!request.body) return null
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let body = '', bytes = 0
  try {
    for (;;) {
      const {done, value} = await reader.read()
      if (done) break
      bytes += value.length
      if (bytes > 8192) { void reader.cancel().catch(() => undefined); return null }
      body += decoder.decode(value, {stream:true})
    }
    const proof = JSON.parse(body + decoder.decode())
    return proof && typeof proof === 'object' ? proof : null
  } catch { return null } finally { reader.releaseLock() }
}
// Assets are shipped with the active plugin; the public gateway is still a fixed host route.
export async function verificationAsset(request: Request, name: string) {
  if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}})
  if (name!=='playcaptcha.js' && name!=='playcaptcha.css' && !CLAW_TOYS.some(toy=>name===`toys/${toy}.png`)) return new Response(null,{status:404})
  try {
    const bytes=await readFile(new URL('../assets/verification/'+name,import.meta.url))
    const type=name.endsWith('.css')?'text/css; charset=utf-8':name.endsWith('.js')?'text/javascript; charset=utf-8':'image/png'
    return new Response(request.method==='HEAD'?null:new Uint8Array(bytes),{headers:{'content-type':type,'cache-control':'no-cache','x-content-type-options':'nosniff'}})
  } catch { return new Response(null,{status:404}) }
}
export function createVerificationApi(host: VerificationHost, publicVerification?: PublicVerification) {
const { db, cookie, cookies, digest, equalTokens, isToken, sendVerifiedJoinNotification } = host
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' }
const cookieName = 'tg_telegram_verification'
type Verification = { rid: number; bot_rid: number; chat_id: string | null; user_id: string; verification_type: string; status: string; expires_at: Date | string; verification_message_id: number | null; mini_app_message_id: number | null; user_chat_id: string | null; join_update_id?: number|string|null; join_mute_applied_at?: Date|string|null; join_event_source?: string|null; join_speech_state?: string|null }
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
type Speech = 'allowed'|'group_read_only'|'member_restricted'|'not_member'|'unconfirmed'
function speechMessage(state: string | null | undefined) {
  switch(state) {
    case 'allowed': return '验证通过，已确认可以在群里发言。'
    case 'group_read_only': return '验证已完成，但该群不允许普通成员发言。请联系群管理员。'
    case 'member_restricted': return '验证已完成，但该账号还有其他发言限制。请联系群管理员。'
    case 'not_member': return '验证已完成，但暂未确认你在群内。请联系群管理员。'
    default: return '验证已完成，但 Telegram 暂未确认发言权限。请回群查看。'
  }
}
function result(message: string, status = 200, speech?: Speech) { return Response.json({ message, ...(speech ? {speech} : {}) }, { status, headers }) }
function tokenFrom(request: Request) { const token = new URL(request.url).searchParams.get('verify'); return isToken(token) ? token : null }
function tokenPage(status: string, type: string, completeUrl: string, challenge?: {siteKey?: string; tokenHash: string; nonce: string; joinTarget?: string; joinSpeech?: string|null}) {
  const nonce = challenge ? ` nonce="${escapeHtml(challenge.nonce)}"` : ''
  const assetBase = challenge?.joinTarget ? '/api/telegram/verify?asset=' : '/captcha/'
  const ready = status === 'pending'
  const content = ready
    ? `<div id="playcaptcha-root" data-complete-url="${escapeHtml(completeUrl)}" data-asset-base="${assetBase}toys/"${challenge?.joinTarget ? ` data-join-target="${escapeHtml(challenge.joinTarget)}"` : ''}></div><div id="verification-feedback" role="status" aria-live="polite"></div>`
    : status === 'verified'
      ? `<section class="verification-state"><h1>验证已完成</h1><p>${escapeHtml(challenge?.joinTarget ? speechMessage(challenge.joinSpeech) : '可以关闭此页面并返回 Telegram。')}</p></section>`
      : `<section class="verification-state"><h1>验证链接已失效</h1><p>${type === 'ad_challenge' ? '违规验证已超时，系统将按照群组策略执行永久封禁并移出群组。' : '请返回 Telegram 重新发起验证。'}</p></section>`
  const appScript = `<script${nonce}>(()=>{const app=window.Telegram&&window.Telegram.WebApp;if(!app)return;app.ready();app.expand();app.setHeaderColor('#edf1f3');app.setBackgroundColor('#edf1f3');const feedback=document.getElementById('verification-feedback');if(feedback)new MutationObserver(()=>{if(feedback.textContent.includes('验证通过'))setTimeout(()=>app.close(),650)}).observe(feedback,{childList:true,characterData:true,subtree:true})})()</script>`
  const captchaScript = ready ? `<script${nonce} src="${assetBase}playcaptcha.js${challenge?.joinTarget ? '&amp;v='+manifest.version : ''}" defer></script>` : ''
  const provider = ready && challenge?.siteKey ? `<script${nonce} defer src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"></script>
    <script${nonce} src="/captcha/telegram-proof.js" defer></script>` : ''
  const providerData = ready && challenge?.siteKey ? `<div id="telegram-proof" data-site-key="${escapeHtml(challenge.siteKey)}" data-cdata="${escapeHtml(challenge.tokenHash)}"></div>` : ''
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover"><meta name="csrf-token" content="native-verification"><title>Telegram 人机验证</title><link rel="stylesheet" href="${assetBase}playcaptcha.css"><script src="https://telegram.org/js/telegram-web-app.js"${nonce}></script><style${nonce}>:root{color-scheme:light;--clawcap-bg:#fff;--clawcap-ink:#17191c;--clawcap-muted:#69707a;--clawcap-accent:#176b87;--clawcap-action:#e34b55}*{box-sizing:border-box}html,body{min-height:100%;margin:0;background:#edf1f3;color:#17191c;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}body{min-height:100vh;min-height:var(--tg-viewport-stable-height,100svh);display:flex;align-items:flex-start;justify-content:center;padding:max(12px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(14px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));overflow-x:hidden}.verification-shell{display:flex;width:min(100%,430px);margin:auto;flex-direction:column;align-items:center}.verification-brand{width:100%;margin:0 0 12px;color:#4d5963;font-size:13px;text-align:center}#playcaptcha-root{display:flex;width:100%;align-items:flex-start;justify-content:center}.verification-state{padding:28px 24px;border:1px solid #d8dee2;border-radius:12px;background:#fff;text-align:center;box-shadow:0 12px 35px #18242d14}.verification-state h1{margin:0 0 8px;font-size:20px}.verification-state p{margin:0;color:#69707a;font-size:14px;line-height:1.6}#verification-feedback{width:100%;min-height:24px;margin-top:10px;color:#176b87;font-size:13px;text-align:center}@media(max-height:760px){:root{--captcha-mini-scale:.88}.verification-brand{margin-bottom:8px}}@media(max-width:380px){:root{--captcha-mini-scale:.82}}@media(max-height:660px){:root{--captcha-mini-scale:.78}.verification-brand{font-size:12px}}</style>${provider}${captchaScript}</head><body><main class="verification-shell"><p class="verification-brand">Telegram 安全验证</p>${content}${providerData}</main>${appScript}</body></html>`
}
async function telegram(botToken: string, method: string, payload: Record<string, unknown>) {
  if (process.env.PLATFORM_TELEGRAM_ACTIONS !== 'true') return { ok: false, description: '当前开发环境 Telegram 操作已关闭' }
  try {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), redirect: 'error', signal: AbortSignal.timeout(12_000) })
    return await response.json() as { ok?: boolean; description?: string; result?: Record<string, unknown> }
  } catch { return { ok: false, description: 'Telegram 接口暂时无法连接' } }
}
const ALL_CHAT_PERMISSIONS = {can_send_messages:true,can_send_audios:true,can_send_documents:true,can_send_photos:true,can_send_videos:true,can_send_video_notes:true,can_send_voice_notes:true,can_send_polls:true,can_send_other_messages:true,can_add_web_page_previews:true,can_react_to_messages:true,can_edit_tag:true,can_change_info:true,can_invite_users:true,can_pin_messages:true,can_manage_topics:true}
const statusOf = (m: Record<string, unknown> | undefined) => String(m?.status ?? '')
const present = (m: Record<string, unknown> | undefined) => ['creator','administrator','member'].includes(statusOf(m)) || (statusOf(m)==='restricted' && m?.is_member===true)
async function getMember(token: string, payload: Record<string, unknown>) {
  const reply=await telegram(token,'getChatMember',payload)
  return reply.ok ? reply.result : undefined
}
async function memberSpeech(token: string, chatId: string|null, member: Record<string, unknown> | undefined): Promise<Speech> {
  const status=statusOf(member)
  if (!status) return 'unconfirmed'
  if (!present(member)) return 'not_member'
  if (status==='creator'||status==='administrator') return 'allowed'
  if (status==='restricted') return member?.can_send_messages===true ? 'allowed' : 'member_restricted'
  const chat=await telegram(token,'getChat',{chat_id:chatId})
  const permissions=chat.ok ? chat.result?.permissions as Record<string,unknown>|undefined : undefined
  if (!permissions || typeof permissions.can_send_messages!=='boolean') return 'unconfirmed'
  return permissions.can_send_messages ? 'allowed' : 'group_read_only'
}
async function stillOwnsJoinMute(row: Verification, token: string, member: Record<string, unknown>|undefined) {
  if (statusOf(member)!=='restricted' || member?.is_member!==true || member.can_send_messages!==false) return false
  if (!row.join_mute_applied_at) {
    // Only an older, already pending direct-join challenge may use the legacy release path.
    if (row.join_speech_state!=null || row.join_event_source==='request' || row.verification_type!=='join_member' || !row.verification_message_id) return false
    const record=await db.query("SELECT 1 FROM t_telegram_moderated_member WHERE bot_rid=$1 AND chat_id=$2 AND user_id=$3 AND status='active' AND (restricted_until IS NULL OR restricted_until>now()) LIMIT 1",[row.bot_rid,row.chat_id,row.user_id])
    return record.rows.length===0 && Number(member.until_date)===0 && member.can_send_photos===false && member.can_send_other_messages===false
  }
  const external=await db.query(`SELECT 1 FROM t_telegram_moderated_member
     WHERE bot_rid=$1 AND chat_id=$2 AND user_id=$3 AND status='active' AND (restricted_until IS NULL OR restricted_until>now())
    UNION ALL SELECT 1 FROM t_platform_telegram_update
     WHERE bot_rid=$1 AND received_at>=$4::timestamptz AND update_id>=COALESCE($6::bigint,0)
       AND update_body #>> '{chat_member,chat,id}'=$2::text
       AND update_body #>> '{chat_member,new_chat_member,user,id}'=$3::text
       AND update_body #>> '{chat_member,from,id}'<>$5
       AND update_body #>> '{chat_member,new_chat_member,status}' IN ('restricted','kicked')
    LIMIT 1`,[row.bot_rid,row.chat_id,row.user_id,row.join_mute_applied_at,token.split(':',1)[0],row.join_update_id??null])
  return external.rows.length===0 && Number(member.until_date)===0 && member.can_send_photos===false && member.can_send_other_messages===false
}
async function audit(row: Verification, status: 'passed' | 'failed', promptMessageId: number | null, speech?: Speech) {
  const prefix = row.verification_type === 'ad_challenge' ? 'ad' : row.verification_type
  await db.query(`INSERT INTO t_telegram_moderation_log(bot_rid,chat_id,user_id,message_id,event_type,action,score,reasons,content_preview,create_time)
    VALUES($1,$2,$3,$4,$5,$6,0,$7,$8,now())`, [row.bot_rid, row.chat_id, row.user_id, promptMessageId, `${prefix}_verification_${status}`.slice(0, 40), status, status === 'passed' ? (speech ? speechMessage(speech) : '用户已完成人机验证') : 'Telegram 放行失败', `验证记录 #${row.rid}`])
}
async function telegramVerificationApi(request: Request) {
  const token = tokenFrom(request)
  if (!token) return result('验证链接不存在。', 404)
  const tokenHash = digest(token)
  const publicOrigin = publicVerification?.origin()
  if (publicVerification && !publicOrigin) return result('验证服务暂未配置，请联系群管理员。', 503)
  const sessionCookie = (value: string, seconds: number) => publicVerification
    ? `${cookieName}=${value}; Path=${publicVerification.path}; HttpOnly; SameSite=Lax; Max-Age=${seconds}${publicOrigin?.startsWith('https:') ? '; Secure' : ''}`
    : cookie(cookieName, value, seconds)
  const found = await db.query<Verification>('SELECT rid,bot_rid,chat_id::text,user_id::text,verification_type,status,expires_at,verification_message_id,mini_app_message_id,user_chat_id::text,join_update_id,join_mute_applied_at,join_event_source,join_speech_state FROM t_telegram_verification WHERE token_hash=$1 LIMIT 1', [tokenHash])
  const row = found.rows[0]
  if (!row) return result('验证链接不存在。', 404)
  const join = isJoin(row.verification_type)
  const siteKey = join ? undefined : publicVerification?.siteKey()
  if (publicVerification && !join && !siteKey) return result('验证服务暂未配置，请联系群管理员。', 503)
  if (request.method === 'GET') {
    const expired = row.status === 'pending' && new Date(row.expires_at).getTime() <= Date.now()
    const displayStatus = expired ? 'expired' : row.status
    const origin = publicOrigin || process.env.PLATFORM_ORIGIN
    if (!origin) return result('验证服务地址尚未配置。', 503)
    const completeUrl = new URL((publicVerification?.path ?? '/api/moderation') + '?verify=' + encodeURIComponent(token), new URL(origin).origin).toString()
    const nonce = randomBytes(16).toString('base64')
    const page = tokenPage(displayStatus, row.verification_type, completeUrl, {siteKey, tokenHash, nonce, joinTarget:join ? joinClawTarget(tokenHash) : undefined,joinSpeech:row.join_speech_state})
    const response = new Response(page, { status: ['expired', 'expiring'].includes(displayStatus) ? 410 : 200, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } })
    const provider = siteKey ? ' https://challenges.cloudflare.com' : ''
    response.headers.set('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${nonce}' https://telegram.org${provider}; style-src 'self' 'nonce-${nonce}'; style-src-attr 'unsafe-inline'; img-src 'self' data:; frame-src ${provider.trim() || "'none'"}; connect-src 'self'${provider}; base-uri 'none'; form-action 'none'`)
    if (displayStatus === 'pending') {
      const remaining = Math.max(1, Math.min(86400, Math.floor((new Date(row.expires_at).getTime() - Date.now()) / 1000)))
      response.headers.append('Set-Cookie', sessionCookie(tokenHash, remaining))
    }
    return response
  }
  if (request.method !== 'POST') return result('请求方法不支持。', 405)
  const origin = publicOrigin || (process.env.PLATFORM_ORIGIN ? new URL(process.env.PLATFORM_ORIGIN).origin : '')
  if (!origin || request.headers.get('origin') !== origin || !request.headers.get('content-type')?.startsWith('application/json')) return result('请求来源无效。', 403)
  const gate = cookies(request)[cookieName]
  if (!gate || !equalTokens(gate, tokenHash) || request.headers.get('x-csrf-token') !== 'native-verification') return result('验证会话已失效，请重新打开验证链接。', 419)
  if (join) {
    if (!publicVerification) return result('请从机器人私聊打开最新的入群验证。', 403)
    const proof = await readJoinProof(request)
    const botToken = (await db.query<{bot_token:string}>('SELECT bot_token FROM t_telegram_bot WHERE rid=$1', [row.bot_rid])).rows[0]?.bot_token
    if (!botToken || !proof || !isSignedTelegramUser(proof.initData, botToken, row.user_id)) return result('请使用指定 Telegram 账号，从机器人私聊打开验证。', 403)
    if (proof.toy !== joinClawTarget(tokenHash)) return result('请抓取指定玩具。', 422)
  }
  if (publicVerification && !join && !await publicVerification.verify(request, tokenHash)) return result('人机验证失败或已过期，请重试。', 422)
  const client = await db.connect()
  let verification: Verification | undefined
  try {
    await client.query('BEGIN')
    const found = await client.query<Verification>('SELECT rid,bot_rid,chat_id::text,user_id::text,verification_type,status,expires_at,verification_message_id,mini_app_message_id,user_chat_id::text,join_update_id,join_mute_applied_at,join_event_source,join_speech_state FROM t_telegram_verification WHERE token_hash=$1 FOR UPDATE', [tokenHash])
    verification = found.rows[0]
    if (!verification) { await client.query('ROLLBACK'); return result('验证链接不存在。', 404) }
    if (verification.status === 'verified') { await client.query('COMMIT'); return result(isJoin(verification.verification_type) ? speechMessage(verification.join_speech_state) : '验证已经完成。') }
    if (verification.status !== 'pending' || new Date(verification.expires_at).getTime() <= Date.now()) { await client.query('ROLLBACK'); return result('验证链接已失效。', 410) }
    if (!['join_request', 'join_member', 'ad_challenge', 'support'].includes(verification.verification_type)) { await client.query('ROLLBACK'); return result('此验证类型尚未迁移。', 409) }
    await client.query("UPDATE t_telegram_verification SET status='processing',update_time=now() WHERE rid=$1", [verification.rid])
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally { client.release() }
  if (!verification) return result('验证链接不存在。', 404)

  const bot = await db.query<{ bot_token: string; bot_username: string | null; bot_admin_username: string | null }>('SELECT bot_token,bot_username,bot_admin_username FROM t_telegram_bot WHERE rid=$1', [verification.bot_rid])
  const botToken = bot.rows[0]?.bot_token
  if (!botToken) {
    await db.query("UPDATE t_telegram_verification SET status='pending',update_time=now() WHERE rid=$1 AND status='processing'", [verification.rid])
    return result('机器人配置不存在。', 404)
  }
  if (verification.verification_type === 'support') {
    const settings = await db.query<{ support_verified_minutes: number }>('SELECT support_verified_minutes FROM t_telegram_bot_moderation_config WHERE bot_rid=$1 AND support_enabled=true', [verification.bot_rid])
    if (!verification.user_chat_id || !settings.rows[0]) {
      await db.query("UPDATE t_telegram_verification SET status='pending',update_time=now() WHERE rid=$1 AND status='processing'", [verification.rid])
      return result('客服会话已关闭或机器人配置已停用。', 409)
    }
    await db.query("UPDATE t_telegram_verification SET status='verified',verified_at=now(),expires_at=now()+($2::text||' minutes')::interval,update_time=now() WHERE rid=$1 AND status='processing'", [verification.rid, Math.max(5, Number(settings.rows[0].support_verified_minutes) || 1440)])
    await audit(verification, 'passed', verification.verification_message_id)
    if (verification.verification_message_id) void telegram(botToken, 'deleteMessage', { chat_id: verification.user_chat_id, message_id: verification.verification_message_id })
    void telegram(botToken, 'sendMessage', { chat_id: verification.user_chat_id, text: '验证通过，客服会话已开启。请直接发送文字、图片或文件；发送 /endsupport 可结束会话。' })
    const response = result('验证通过，客服会话已开启。')
    response.headers.append('Set-Cookie', sessionCookie('', 0))
    return response
  }
  const payload = { chat_id: verification.chat_id, user_id: verification.user_id }
  let speech: Speech | undefined
  let telegramResult: {ok?:boolean; description?:string}
  if (verification.verification_type==='ad_challenge') {
    telegramResult=await telegram(botToken,'restrictChatMember',{...payload,permissions:ALL_CHAT_PERMISSIONS,use_independent_chat_permissions:true})
  } else {
    if (verification.verification_type==='join_request') {
      // Finish join requests that were issued on the old private-first build.
      telegramResult=await telegram(botToken,'approveChatJoinRequest',payload)
    } else {
      telegramResult={ok:true}
    }
    let member=await getMember(botToken,payload)
    if (verification.verification_type==='join_request' && present(member)) telegramResult={ok:true}
    if (telegramResult.ok && await stillOwnsJoinMute(verification,botToken,member)) {
      telegramResult=await telegram(botToken,'restrictChatMember',{...payload,permissions:ALL_CHAT_PERMISSIONS,use_independent_chat_permissions:true})
      if (telegramResult.ok) {
        member=await getMember(botToken,payload)
        if (await stillOwnsJoinMute(verification,botToken,member)) {
          const retry=await telegram(botToken,'restrictChatMember',{...payload,permissions:ALL_CHAT_PERMISSIONS,use_independent_chat_permissions:true})
          if (retry.ok) member=await getMember(botToken,payload)
        }
      }
    }
    if (telegramResult.ok) {
      speech=await memberSpeech(botToken,verification.chat_id,member)
      // Telegram may briefly return the old rights just after an update.
      if (speech==='unconfirmed' || speech==='not_member' || (speech==='member_restricted' && verification.join_mute_applied_at)) {
        const refreshed=await getMember(botToken,payload)
        if (refreshed) speech=await memberSpeech(botToken,verification.chat_id,refreshed)
      }
    }
  }
  if (!telegramResult.ok) {
    await db.query("UPDATE t_telegram_verification SET status='pending',update_time=now() WHERE rid=$1 AND status='processing'", [verification.rid])
    await audit(verification, 'failed', verification.verification_message_id)
    return result(`Telegram 放行失败：${telegramResult.description || '请求失败，请稍后重试。'}`, 502)
  }
  await db.query("UPDATE t_telegram_verification SET status='verified',verified_at=now(),update_time=now(),join_speech_state=$2 WHERE rid=$1 AND status='processing'", [verification.rid,speech??null])
  if (verification.verification_type === 'ad_challenge') await db.query("UPDATE t_telegram_moderated_member SET status='released',update_time=now() WHERE bot_rid=$1 AND chat_id=$2 AND user_id=$3 AND status='active'", [verification.bot_rid, verification.chat_id, verification.user_id])
  await audit(verification, 'passed', verification.verification_message_id,speech)
  const promptChatId = ['join_request','support'].includes(verification.verification_type) ? verification.user_chat_id : verification.chat_id
  const cleanup = []
  if (verification.verification_message_id && promptChatId) {
    const prompt = { chat_id: promptChatId, message_id: verification.verification_message_id }
    cleanup.push(telegram(botToken, 'deleteMessage', prompt).then(deleted =>
      !deleted.ok && verification!.verification_type === 'join_member'
        ? telegram(botToken, 'editMessageReplyMarkup', { ...prompt, reply_markup:{ inline_keyboard:[] } }).then(() => undefined)
        : undefined))
  }
  if (verification.mini_app_message_id && verification.user_chat_id) {
    cleanup.push(telegram(botToken, 'deleteMessage', { chat_id: verification.user_chat_id, message_id: verification.mini_app_message_id }))
  }
  await Promise.all(cleanup)
  if (isJoin(verification.verification_type) && verification.chat_id && speech!=='not_member') {
    try {
      await sendVerifiedJoinNotification({ pool: db, fetcher: fetch, botRid: verification.bot_rid, token: botToken, bot: bot.rows[0], chatId: verification.chat_id, userId: verification.user_id })
    } catch { /* A welcome-message failure must not undo Telegram approval or completed verification. */ }
  }
  const response = result(speech ? speechMessage(speech) : '验证通过，可以返回 Telegram。',200,speech)
  response.headers.append('Set-Cookie', sessionCookie('', 0))
  return response
}

return telegramVerificationApi
}
