import { createHmac } from 'node:crypto'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { telegramVerificationChallenge } from './telegram-verification-challenge.server'
import { telegramVerificationUrl } from '../../packages/plugin-groups/src/verification-origin.js'
import { createVerificationApi, joinClawTarget } from '../../packages/plugin-groups/src/verification-api.source'

const base = 'https://webhook.example.test'
const token = '1'.repeat(64)
const hash = '2'.repeat(64)
const keys = { APP_ENV: 'production', PLATFORM_ORIGIN: 'https://admin.example.test', WEBHOOK_PUBLIC_ORIGIN: base, TELEGRAM_VERIFICATION_TURNSTILE_SITE_KEY: 'dummy-site-key', TELEGRAM_VERIFICATION_TURNSTILE_SECRET: 'dummy-secret' }
const setEnv = () => Object.assign(process.env, keys)
const complete = (proof: string, origin = base) => new Request(base + '/api/telegram/verify?verify=' + token, { method:'POST', headers:{ origin, 'content-type':'application/json', 'x-csrf-token':'native-verification', cookie: 'tg_telegram_verification=' + hash }, body: JSON.stringify({ turnstileToken: proof }) })

test('public links never fall back to the admin host in production', () => {
  setEnv()
  assert.equal(telegramVerificationUrl(token), base + '/api/telegram/verify?verify=' + token)
  delete process.env.WEBHOOK_PUBLIC_ORIGIN
  assert.equal(telegramVerificationUrl(token), undefined)
  process.env.WEBHOOK_PUBLIC_ORIGIN = process.env.PLATFORM_ORIGIN
  assert.equal(telegramVerificationUrl(token), undefined)
  setEnv()
})

test('provider proof must match expected hostname, action, and individual verification', async () => {
  setEnv()
  let provider: Record<string, unknown> = { success:true, hostname:'webhook.example.test', action:'telegram_verify', cdata:hash }
  let calls = 0
  const challenge = telegramVerificationChallenge(async (_url, options) => {
    calls++
    assert.equal(new URLSearchParams(options?.body as URLSearchParams).get('response'), 'fixture')
    return Response.json(provider)
  })
  assert.equal(await challenge.verify(complete('fixture'), hash), true)
  for (const changed of [{ cdata:'another' }, { hostname:'admin.example.test' },{ action:'admin_login' },{ success:false }]) {
    const old = provider; provider = {...provider,...changed}
    assert.equal(await challenge.verify(complete('fixture'), hash), false)
    provider = old
  }
  assert.equal(await challenge.verify(complete('x'.repeat(10_000)), hash), false)
  assert.equal(calls, 5)
})

test('verification page stays public, while POST rejects wrong origin or unverified challenges before the database write', async () => {
  setEnv()
  let connections = 0
  const mock = {
    db: {query: async () => ({rows:[{rid:1,verification_type:'ad_challenge',status:'pending',expires_at:new Date(Date.now()+60000)}]}), connect:async () => {connections++; throw Error('unexpected write')} },
    cookie: () => {throw Error('legacy cookie used')}, cookies: () => ({tg_telegram_verification:hash}),
    digest: () => hash, equalTokens: (a:string,b:string)=>a===b, isToken: (v:unknown)=>typeof v==='string' && /^[a-f0-9]{64}$/.test(v),
    sendVerifiedJoinNotification: async () => false,
  }
  const options = telegramVerificationChallenge(async () => Response.json({success:false}))
  const handler = createVerificationApi(mock as never, options)
  const page = await handler(new Request(base + '/api/telegram/verify?verify=' + token))
  assert.equal(page.status, 200)
  assert.match(page.headers.get('set-cookie') || '', /Path=\/api\/telegram\/verify; HttpOnly; SameSite=Lax; Max-Age=\d+; Secure/)
  const html = await page.text()
  assert.match(html, /id="playcaptcha-root"/)
  assert.match(html, /src="\/captcha\/playcaptcha[.]js"/)
  assert.match(html, /href="\/captcha\/playcaptcha[.]css"/)
  assert.match(html, /src="\/captcha\/telegram-proof[.]js"/)
  assert.match(html, /data-complete-url="https:\/\/webhook[.]example[.]test\/api\/telegram\/verify\?verify=/)
  assert.doesNotMatch(html, /class="cf-turnstile"/)
  assert.doesNotMatch(html,/admin\.example\.test/)
  assert.equal((await handler(complete('fixture', 'https://admin.example.test'))).status, 403)
  assert.equal((await handler(complete('fixture'))).status, 422)
  assert.equal(connections, 0)
})

test('join claw needs no Turnstile and releases only the signed Telegram user; removes the two exact prompts', async () => {
  const botToken = '12345:test-only-token'
  const row = {rid:31,bot_rid:4,chat_id:'-1009',user_id:'55',user_chat_id:'55',verification_type:'join_member',status:'pending',expires_at:new Date(Date.now()+60000),verification_message_id:90,mini_app_message_id:91,join_mute_applied_at:new Date(),join_speech_state:'unconfirmed'}
  const args: Array<[string,unknown]> = []
  let writes = 0, welcome = 0
  const signed = (id: number, age = 0) => {
    const p = new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)-age),user:JSON.stringify({id})})
    const key = createHmac('sha256','WebAppData').update(botToken).digest()
    p.set('hash',createHmac('sha256',key).update(Array.from(p, ([k,v]) => k+'='+v).join('\n')).digest('hex'))
    return p.toString()
  }
  const make = (body:unknown) => new Request(base+'/api/telegram/verify?verify='+token,{method:'POST',headers:{origin:base,'content-type':'application/json','x-csrf-token':'native-verification'},body:JSON.stringify(body)})
  const opts = {origin:() => base,path:'/api/telegram/verify',siteKey:() => undefined,verify:async () => {throw Error('join must not contact Turnstile')}}
  const query = async (sql: string) => {
    if(sql.startsWith('SELECT bot_token')) return {rows:[{bot_token:botToken}]}
    if(sql.includes('FROM t_telegram_moderated_member')) return {rows:externalMute ? [{check:1}] : []}
    if(sql.includes('FROM t_telegram_verification')) return {rows:[row]}
    return {rows:[]}
  }
  const mock = {
    db:{query,connect:async()=>{writes++;return {query,release(){}}}},cookies:()=>({tg_telegram_verification:hash}),
    cookie:()=>'',digest:()=>hash,equalTokens:(a:string,b:string)=>a===b,isToken:(v:unknown)=>v===token,
    sendVerifiedJoinNotification:async()=>{welcome++;return false}
  }
  let muted=true, groupCanSpeak=true, externalMute=false
  const oldActions=process.env.PLATFORM_TELEGRAM_ACTIONS, oldFetch=globalThis.fetch
  process.env.PLATFORM_TELEGRAM_ACTIONS='true'
  globalThis.fetch=async (url,init)=>{
    const method=String(url).split('/').pop()!
    args.push([method,JSON.parse(String(init?.body))])
    if(method==='getChatMember')return Response.json({ok:true,result:muted?{status:'restricted',is_member:true,can_send_messages:false,can_send_photos:false,can_send_other_messages:false,until_date:0}:{status:'member'}})
    if(method==='getChat')return Response.json({ok:true,result:{permissions:{can_send_messages:groupCanSpeak}}})
    if(method==='restrictChatMember')muted=false
    return Response.json({ok:true})
  }
  try {
    const handler = createVerificationApi(mock as never,opts)
    const get = await handler(new Request(base+'/api/telegram/verify?verify='+token))
    assert.equal(get.status,200)
    assert.doesNotMatch((await get.text()), /turnstile|telegram-proof/)
    assert.doesNotMatch(get.headers.get('content-security-policy') || '', /cloudflare/)
    const toy = joinClawTarget(hash)
    assert.equal((await handler(make({initData:signed(56),toy}))).status,403)
    assert.equal((await handler(make({initData:signed(55)+'&auth_date=123',toy}))).status,403)
    assert.equal((await handler(make({initData:signed(55,1000),toy}))).status,403)
    assert.equal((await handler(make({initData:signed(55),toy:'wrong'}))).status,422)
    assert.equal(writes,0)
    const passed=await handler(make({initData:signed(55),toy}))
    assert.equal(passed.status,200)
    assert.equal((await passed.json()).speech,'allowed')
    assert.deepEqual(args.slice(-2),[['deleteMessage',{chat_id:'-1009',message_id:90}],['deleteMessage',{chat_id:'55',message_id:91}]])
    assert.deepEqual(args.slice(0,4).map(([method])=>method),['getChatMember','restrictChatMember','getChatMember','getChat'])
    assert.equal(welcome,1)
    args.length=0; muted=false; groupCanSpeak=false
    assert.equal((await (await handler(make({initData:signed(55),toy}))).json()).speech,'group_read_only')
    assert.equal(args.some(([method])=>method==='restrictChatMember'),false)
    args.length=0; muted=true; externalMute=true
    assert.equal((await (await handler(make({initData:signed(55),toy}))).json()).speech,'member_restricted')
    assert.equal(args.some(([method])=>method==='restrictChatMember'),false)
  } finally {globalThis.fetch=oldFetch;if(oldActions==null)delete process.env.PLATFORM_TELEGRAM_ACTIONS;else process.env.PLATFORM_TELEGRAM_ACTIONS=oldActions}
})
