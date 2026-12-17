import type {Pool} from 'pg'

type Database = Pick<Pool,'query'|'connect'>
type Chat = {id?:number|string;type?:string;title?:string;username?:string}
type Member = {status?:string;is_member?:boolean;user?:{id?:number|string}}
type Message = {chat?:Chat;date?:number;edit_date?:number;new_chat_title?:string;from?:{id?:number|string}}
type Update = {
 my_chat_member?:{chat?:Chat;date?:number;new_chat_member?:Member}
 chat_member?:{chat?:Chat;date?:number}
 chat_join_request?:{chat?:Chat;date?:number}
 message?:Message;edited_message?:Message;callback_query?:{message?:Message}
}
type Inbox = {rid:string;bot_rid:number;received_at:Date;update_body:Update;bot_id:string|null}
type Observation = {id:string;type:'group'|'supergroup';title:string|null;username:string|null;at:Date;membership:'active'|'inactive'|null;admin:'Y'|'N'|null;fromCallback:boolean}

export function classifyGroupActivity(update:Update, receivedAt:Date, botId?:string|null):Observation|null {
  const membership=update.my_chat_member
  const callback=update.callback_query?.message
  const edited=update.edited_message
  const source=membership ?? update.message ?? edited ?? update.chat_member ?? update.chat_join_request ?? callback
  if (!source?.chat || !['group','supergroup'].includes(String(source.chat.type))) return null
  const chat=source.chat, id=String(chat.id??''), type=chat.type as Observation['type']
  if(!/^-[1-9][0-9]{0,15}$/.test(id)||!Number.isSafeInteger(Number(id)))return null
  if(source===callback && (!botId || String(callback?.from?.id)!==botId || !callback?.date))return null
  const date=source===edited?(edited?.edit_date??edited?.date):source===callback?undefined:source.date
  const timestamp=Number.isSafeInteger(date)&&Number(date)>0?new Date(Number(date)*1000):receivedAt
  if(!Number.isFinite(timestamp.getTime())||!Number.isFinite(receivedAt.getTime()))return null
  const at=timestamp>receivedAt?receivedAt:timestamp
  // An old inline keyboard can provide a chat ID, but not authoritative title or membership.
  const officialTitle=source===update.message?(update.message?.new_chat_title??chat.title):chat.title
  const title=source!==callback&&typeof officialTitle==='string'?Array.from(officialTitle.trim()).slice(0,200).join('')||null:null
  const username=source!==callback&&typeof chat.username==='string'&&/^[a-z0-9_]{1,64}$/i.test(chat.username)?chat.username:null
  if (!membership) return {id,type,title,username,at,membership:null,admin:null,fromCallback:source===callback}
  const self=membership.new_chat_member
  if(self?.user?.id!=null&&botId&&String(self.user.id)!==botId)return null
  if (!self?.status) return null
  const admin=['administrator','creator'].includes(self.status)
  const active=admin||self.status==='member'||(self.status==='restricted'&&self.is_member===true)
  if(!active&&!['left','kicked','restricted'].includes(self.status))return null
  return {id,type,title,username,at,membership:active?'active':'inactive',admin:active?(admin?'Y':'N'):null,fromCallback:false}
}

export async function syncObservedTelegramGroups(pool:Database,{batchSize=60,shouldContinue=()=>true}:{batchSize?:number;shouldContinue?:()=>boolean}={}) {
  if(!shouldContinue())return 0
  const client=await pool.connect()
  try {
    await client.query('BEGIN')
    const state=await client.query<{state:string}>("SELECT state FROM t_platform_plugin_lifecycle WHERE plugin_id='groups'")
    if(state.rows[0] && state.rows[0].state!=='active'){await client.query('COMMIT');return 0}
    const {rows}=await client.query<Inbox>(`SELECT u.rid::text,u.bot_rid,u.received_at AT TIME ZONE current_setting('TimeZone') AS received_at,
      u.update_body, split_part(b.bot_token,':',1) AS bot_id FROM t_platform_telegram_update u
      JOIN t_telegram_bot b ON u.bot_rid=b.rid
      WHERE u.groups_observed_at IS NULL AND u.received_at>=now()-interval '24 hours'
        AND (
         u.update_body #>> '{message,chat,type}' IN ('group','supergroup')
         OR u.update_body #>> '{edited_message,chat,type}' IN ('group','supergroup')
         OR u.update_body #>> '{callback_query,message,chat,type}' IN ('group','supergroup')
         OR u.update_body #>> '{my_chat_member,chat,type}' IN ('group','supergroup')
         OR u.update_body #>> '{chat_member,chat,type}' IN ('group','supergroup')
         OR u.update_body #>> '{chat_join_request,chat,type}' IN ('group','supergroup')
        )
      ORDER BY u.received_at,u.rid LIMIT $1 FOR UPDATE OF u SKIP LOCKED`,[Math.max(1,Math.min(150,batchSize))])
    // Acquire matching bot/chat locks in a consistent order; manual import and membership sync use the same key.
    const activity=rows.map(row=>({row,observation:classifyGroupActivity(row.update_body,row.received_at,row.bot_id)}))
      .sort((a,b)=>a.row.bot_rid-b.row.bot_rid || (a.observation?.id??'').localeCompare(b.observation?.id??''))
    for(const {row,observation:o} of activity){
      if (!o) continue
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))',[row.bot_rid,o.id])
      const excluded=await client.query('SELECT 1 FROM t_platform_group_discovery_exclusion WHERE bot_rid=$1 AND tg_groupid=$2',[row.bot_rid,o.id])
      if(excluded.rowCount)continue
      const current=(await client.query<{rid:string;status:number;fresh:boolean;membership_fresh:boolean}>(`SELECT rid::text,status,
        GREATEST(last_time,stop_time) IS NULL OR GREATEST(last_time,stop_time)<=($3::timestamptz AT TIME ZONE current_setting('TimeZone')) AS fresh,
        COALESCE(groups_membership_event_at,stop_time AT TIME ZONE current_setting('TimeZone')) IS NULL
          OR COALESCE(groups_membership_event_at,stop_time AT TIME ZONE current_setting('TimeZone'))<=$3::timestamptz AS membership_fresh
        FROM t_telegram_bot_group WHERE bot_rid=$1 AND tg_groupid=$2 ORDER BY rid LIMIT 1 FOR UPDATE`,[row.bot_rid,o.id,o.at])).rows[0]
      if (current && (o.membership ? current.membership_fresh : current.fresh)) {
        if(o.membership==='inactive') {
          await client.query("UPDATE t_telegram_bot_group SET status=2,groups_membership_event_at=$2::timestamptz,stop_time=$2::timestamptz AT TIME ZONE current_setting('TimeZone') WHERE rid=$1 AND status<>3",[current.rid,o.at])
        } else if(current.status===1||o.membership==='active'||(current.status===2&&current.fresh&&!o.fromCallback)) {
          await client.query(`UPDATE t_telegram_bot_group SET group_type=$2,tg_groupnickname=COALESCE($3,tg_groupnickname),tg_groupusername=CASE WHEN $7 THEN COALESCE($4,'') ELSE COALESCE($4,tg_groupusername) END,
            last_time=GREATEST(last_time,$5::timestamptz AT TIME ZONE current_setting('TimeZone')),is_admin=CASE WHEN status=2 AND NOT $7 THEN NULL ELSE COALESCE($6,is_admin) END,groups_membership_event_at=CASE WHEN $7 THEN $5::timestamptz ELSE groups_membership_event_at END,status=1,stop_time=NULL WHERE rid=$1`,[current.rid,o.type,current.fresh?o.title:null,current.fresh?o.username:null,o.at,o.admin,o.membership==='active'])
        }
      } else if(!current && o.membership!=='inactive') {
        await client.query(`INSERT INTO t_telegram_bot_group(bot_rid,group_type,tg_groupid,tg_groupnickname,tg_groupusername,status,is_admin,first_time,last_time,groups_membership_event_at)
          VALUES($1,$2,$3,$4,$5,1,$6,$7::timestamptz AT TIME ZONE current_setting('TimeZone'),$7::timestamptz AT TIME ZONE current_setting('TimeZone'),CASE WHEN $8 THEN $7::timestamptz ELSE NULL END)`,[row.bot_rid,o.type,o.id,o.title,o.username,o.admin,o.at,o.membership==='active'])
      }
    }
    if(rows.length)await client.query('UPDATE t_platform_telegram_update SET groups_observed_at=now() WHERE rid=ANY($1::bigint[])',[rows.map(row=>row.rid)])
    await client.query('COMMIT')
    return rows.length
  } catch(error) {await client.query('ROLLBACK').catch(()=>undefined);throw error}
  finally {client.release()}
}
