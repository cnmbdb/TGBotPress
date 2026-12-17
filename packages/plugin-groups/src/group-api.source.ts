import { z } from 'zod'
import type { Pool } from 'pg'
export type GroupIdentity = { id: string; name: string; roles: string[]; permissions: string[]; routes: string[] }
export type GroupApiHost = { db: Pick<Pool, 'query' | 'connect'>; identity: (request: Request) => Promise<GroupIdentity>; can: (user: GroupIdentity, permission: string, route: string) => boolean; run: (handler: () => Promise<Response>) => Promise<Response> }
export function createGroupApi(host: GroupApiHost) {
const { db, can, identity, run } = host

const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
const statusLabels: Record<number, string> = { 1: '使用中', 2: '已停用', 3: '群组不存在' }
function canOpenGroupPage(user: Awaited<ReturnType<typeof identity>>) {
  return user.roles.includes('超级管理员') || (user.permissions.includes('群组用户') && user.permissions.includes('群组列表'))
}
function canGroupAction(user: Awaited<ReturnType<typeof identity>>, permission: string, route: string) {
  return canOpenGroupPage(user) && can(user, permission, route)
}

function groupApi(request: Request) {
  return run(async () => {
    const user = await identity(request)
    if (!canOpenGroupPage(user)) return Response.json({ message: '没有访问权限' }, { status: 403, headers })
    if (request.method === 'GET') {
      const url = new URL(request.url)
      if (url.searchParams.get('action') === 'options') {
        const bots = await db.query('SELECT rid, bot_firstname, bot_username FROM t_telegram_bot ORDER BY rid DESC')
        return Response.json({ bots: bots.rows }, { headers })
      }
      const input = z.object({
        page: z.coerce.number().int().min(1).max(1_000_000).default(1),
        pageSize: z.coerce.number().pipe(z.union([z.literal(10), z.literal(15), z.literal(20), z.literal(30), z.literal(50), z.literal(100)])).default(15),
        search: z.string().trim().max(200).default(''),
        botRid: z.union([z.literal('all'), z.coerce.number().int().positive()]).default('all'),
      }).parse(Object.fromEntries(url.searchParams))
      const cleaned = input.search.replace(/^https?:\/\/t\.me\//i, '').replace(/^@/, '')
      const pattern = `%${cleaned.replace(/[!%_]/g, char => `!${char}`)}%`
      const bot = input.botRid === 'all' ? null : input.botRid
      const where = "($1='%%' OR a.tg_groupusername ILIKE $1 ESCAPE '!' OR a.tg_groupnickname ILIKE $1 ESCAPE '!' OR a.tg_groupid::text ILIKE $1 ESCAPE '!') AND ($2::int IS NULL OR a.bot_rid=$2)"
      const total = await db.query(`SELECT count(*)::int AS total FROM t_telegram_bot_group a WHERE ${where}`, [pattern, bot])
      const rows = await db.query(`SELECT a.rid,a.bot_rid,a.group_type,a.tg_groupid::text AS tg_groupid,a.tg_groupusername,a.tg_groupnickname,a.status,a.is_admin,
        to_char(a.first_time,'YYYY-MM-DD HH24:MI:SS') AS first_time,to_char(a.last_time,'YYYY-MM-DD HH24:MI:SS') AS last_time,
        to_char(a.stop_time,'YYYY-MM-DD HH24:MI:SS') AS stop_time,a.follow_count,b.bot_firstname,b.bot_username
        FROM t_telegram_bot_group a LEFT JOIN t_telegram_bot b ON b.rid=a.bot_rid WHERE ${where}
        ORDER BY a.rid DESC LIMIT $3 OFFSET $4`, [pattern, bot, input.pageSize, (input.page - 1) * input.pageSize])
      return Response.json({ rows: rows.rows.map(row => ({ ...row, status_label: statusLabels[row.status] || `未知状态 (${row.status})`, is_admin_label: row.is_admin === 'Y' ? '管理员' : row.is_admin === 'N' ? '普通' : '未确认' })), total: total.rows[0].total, page: input.page, pageSize: input.pageSize, permissions: { import: user.roles.includes('超级管理员'), send: canGroupAction(user, '发送消息', 'admin.groupuser.group.sendmessage'), delete: canGroupAction(user, '删除群组', 'admin.groupuser.group.delete') }, telegramEnabled: process.env.PLATFORM_TELEGRAM_ACTIONS === 'true' }, { headers })
    }
    if (request.method !== 'POST') return Response.json({ message: '请求方法不支持' }, { status: 405, headers })
    const origin = process.env.PLATFORM_ORIGIN ? new URL(process.env.PLATFORM_ORIGIN).origin : ''
    if (!origin || request.headers.get('origin') !== origin || !request.headers.get('content-type')?.startsWith('application/json')) return Response.json({ message: '请求来源无效' }, { status: 403, headers })
    const length = Number(request.headers.get('content-length') || 0)
    if (length > 8192) return Response.json({ message: '输入内容过长' }, { status: 413, headers })
    const raw = await request.text()
    if (raw.length > 8192) return Response.json({ message: '输入内容过长' }, { status: 413, headers })
    let body: unknown
    try { body = JSON.parse(raw) } catch { return Response.json({ message: '请检查输入内容' }, { status: 400, headers }) }
    const action = z.object({ action: z.enum(['sendmessage', 'delete', 'import']) }).parse(body).action
    if (action === 'import') {
      if (!user.roles.includes('超级管理员')) return Response.json({ message: '没有操作权限' }, { status: 403, headers })
      if (process.env.PLATFORM_TELEGRAM_ACTIONS !== 'true') return Response.json({ message: '当前环境未启用 Telegram 操作' }, { status: 409, headers })
      const input = z.object({ botRid: z.number().int().positive().max(2147483647), chat: z.string().trim().max(120) }).safeParse(body)
      const chat = input.success ? input.data.chat.replace(/^https?:\/\/t\.me\/([a-z0-9_]+)\/?$/i, '@$1') : ''
      if (!input.success || !/^(?:-[1-9]\d{0,15}|@[a-z0-9_]{5,32})$/i.test(chat) || (chat.startsWith('-') && !Number.isSafeInteger(Number(chat)))) {
        return Response.json({ message: '请输入群组的负数 ID、@用户名或公开 t.me 链接' }, { status: 400, headers })
      }
      const { botRid } = input.data
      const bot = await db.query<{ bot_token: string }>('SELECT bot_token FROM t_telegram_bot WHERE rid=$1', [botRid])
      const token = bot.rows[0]?.bot_token
      const botId = Number(token?.split(':')[0])
      if (!token || !/^\d{5,20}:[A-Za-z0-9_-]{20,100}$/.test(token) || !Number.isSafeInteger(botId) || botId < 1) {
        return Response.json({ message: '机器人不存在或 Token 无效' }, { status: 404, headers })
      }
      const readTelegram = async <T,>(method: 'getChat' | 'getChatMember', payload: Record<string, unknown>) => {
        try {
          const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
            redirect: 'error', signal: AbortSignal.timeout(8000),
          })
          if (response.status === 429 || response.status >= 500) return { unavailable: true } as const
          const data = await response.json() as { ok?: boolean; result?: T }
          return { result: response.ok && data.ok ? data.result : undefined } as const
        } catch { return { unavailable: true } as const }
      }
      const retry = () => Response.json({ message: '暂时无法联系 Telegram，请稍后重试' }, { status: 502, headers })
      const info = await readTelegram<{ id?: number; type?: string; username?: string; title?: string }>('getChat', { chat_id: chat.startsWith('@') ? chat : Number(chat) })
      if (info.unavailable) return retry()
      const group = info.result
      if (!group || !Number.isSafeInteger(group.id) || Number(group.id) >= 0 || !['group', 'supergroup'].includes(group.type || '')) {
        return Response.json({ message: '找不到可访问的群组，请检查群组 ID 和机器人是否已加入' }, { status: 422, headers })
      }
      const chatId = String(group.id)
      const membership = await readTelegram<{ status?: string; is_member?: boolean }>('getChatMember', { chat_id: group.id, user_id: botId })
      if (membership.unavailable) return retry()
      const member = membership.result
      if (!member || (!['member', 'administrator', 'creator'].includes(member.status || '') && !(member.status === 'restricted' && member.is_member === true))) {
        return Response.json({ message: 'Telegram 未确认该机器人仍在这个群里' }, { status: 422, headers })
      }
      const isAdmin = ['administrator', 'creator'].includes(member.status || '') ? 'Y' : 'N'
      const client = await db.connect()
      try {
        await client.query('BEGIN')
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))', [botRid, chatId])
        const current = await client.query<{ rid: number }>('SELECT rid FROM t_telegram_bot_group WHERE bot_rid=$1 AND tg_groupid=$2 ORDER BY rid LIMIT 1 FOR UPDATE', [botRid, chatId])
        const values = [botRid, chatId, group.type, group.username || '', group.title || '', isAdmin]
        const result = current.rows[0]
          ? await client.query<{ rid: number }>(`UPDATE t_telegram_bot_group SET group_type=$3,tg_groupusername=$4,tg_groupnickname=$5,is_admin=$6,status=1,last_time=now(),stop_time=NULL
              WHERE bot_rid=$1 AND tg_groupid=$2 AND rid=$7 RETURNING rid`, [...values, current.rows[0].rid])
          : await client.query<{ rid: number }>(`INSERT INTO t_telegram_bot_group(bot_rid,tg_groupid,group_type,tg_groupusername,tg_groupnickname,is_admin,status,first_time,last_time)
              VALUES($1,$2,$3,$4,$5,$6,1,now(),now()) RETURNING rid`, values)
        await client.query('DELETE FROM t_platform_group_discovery_exclusion WHERE bot_rid=$1 AND tg_groupid=$2',[botRid,chatId])
        await client.query('INSERT INTO t_platform_audit_log(admin_id,action,resource_id) VALUES($1,$2,$3)', [user.id, 'groupuser.group.import', result.rows[0].rid])
        await client.query('COMMIT')
        return Response.json({ ok: true, message: current.rows[0] ? '已重新同步群组' : '已识别并收录群组' }, { headers })
      } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
    }
    const rid = z.object({ rid: z.coerce.number().int().positive().max(2147483647) }).parse(body).rid
    if (action === 'delete') {
      if (!canGroupAction(user, '删除群组', 'admin.groupuser.group.delete')) return Response.json({ message: '没有操作权限' }, { status: 403, headers })
      const client = await db.connect()
      try {
        await client.query('BEGIN')
        const row=(await client.query<{bot_rid:number;chat_id:string}>('SELECT bot_rid,tg_groupid::text AS chat_id FROM t_telegram_bot_group WHERE rid=$1',[rid])).rows[0]
        if(row)await client.query('SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))',[row.bot_rid,row.chat_id])
        const deleted = await client.query<{rid:number;bot_rid:number;chat_id:string}>('DELETE FROM t_telegram_bot_group WHERE rid=$1 RETURNING rid,bot_rid,tg_groupid::text AS chat_id', [rid])
        if (!deleted.rowCount) { await client.query('ROLLBACK'); return Response.json({ message: '数据不存在或已删除' }, { status: 404, headers }) }
        await client.query('INSERT INTO t_platform_group_discovery_exclusion(bot_rid,tg_groupid) VALUES($1,$2) ON CONFLICT(bot_rid,tg_groupid) DO NOTHING',[deleted.rows[0].bot_rid,deleted.rows[0].chat_id])
        await client.query('INSERT INTO t_platform_audit_log(admin_id,action,resource_id) VALUES($1,$2,$3)', [user.id, 'groupuser.group.delete', rid])
        await client.query('COMMIT')
        return Response.json({ ok: true, message: '删除成功' }, { headers })
      } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
    }
    if (!canGroupAction(user, '发送消息', 'admin.groupuser.group.sendmessage')) return Response.json({ message: '没有操作权限' }, { status: 403, headers })
    const message = z.object({ message: z.string().trim().min(1).max(4096) }).parse(body).message
    const record = await db.query(`SELECT g.rid,g.bot_rid,g.tg_groupid::text AS tg_groupid,g.status,b.bot_token
      FROM t_telegram_bot_group g LEFT JOIN t_telegram_bot b ON b.rid=g.bot_rid WHERE g.rid=$1`, [rid])
    if (!record.rowCount) return Response.json({ message: '数据不存在' }, { status: 404, headers })
    const group = record.rows[0]
    if (group.status !== 1) return Response.json({ message: '群组状态不为使用中' }, { status: 409, headers })
    if (!group.bot_token) return Response.json({ message: '机器人数据不存在或未配置 Token' }, { status: 409, headers })
    if (process.env.PLATFORM_TELEGRAM_ACTIONS !== 'true') return Response.json({ message: '当前开发环境未启用外部机器人操作' }, { status: 409, headers })
    let telegram: { ok?: boolean; result?: unknown; description?: string }
    try {
      const response = await fetch(`https://api.telegram.org/bot${group.bot_token}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: group.tg_groupid, text: message, parse_mode: 'HTML' }), signal: AbortSignal.timeout(12_000) })
      telegram = await response.json() as typeof telegram
    } catch { return Response.json({ message: '发送失败，请检查服务器网络后重试' }, { status: 502, headers }) }
    if (telegram.ok && telegram.result) {
      await db.query('INSERT INTO t_platform_audit_log(admin_id,action,resource_id) VALUES($1,$2,$3)', [user.id, 'groupuser.group.send_message', rid])
      return Response.json({ ok: true, message: '发送成功' }, { headers })
    }
    const description = telegram.description || 'Telegram 返回未知错误'
    let changedStatus: number | null = null
    if (description === 'Forbidden: user is deactivated') changedStatus = 3
    else if (description === 'Forbidden: bot was kicked from the supergroup chat') changedStatus = 2
    if (changedStatus) await db.query('UPDATE t_telegram_bot_group SET status=$2,stop_time=now() WHERE rid=$1 AND status=1', [rid, changedStatus])
    return Response.json({ message: `发送失败：${description}` }, { status: 502, headers })
  })
}

return groupApi
}
