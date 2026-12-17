import assert from 'node:assert/strict'
import { test } from 'node:test'
import { telegramVerificationChallenge } from './telegram-verification-challenge.server'
import { telegramVerificationUrl } from '../../packages/plugin-groups/src/verification-origin.js'
import { createVerificationApi } from '../../packages/plugin-groups/src/verification-api.source'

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
    db: {query: async () => ({rows:[{rid:1,verification_type:'join_request',status:'pending',expires_at:new Date(Date.now()+60000)}]}), connect:async () => {connections++; throw Error('unexpected write')} },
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
