import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { test } from 'node:test'
import { createWebhookProxy } from './webhook-proxy.mjs'

test('public ingress forwards verification only, with its scoped cookie, not the console', async () => {
  const upstream = createServer((request, response) => response.end(JSON.stringify({ url: request.url, cookie: request.headers.cookie, auth: request.headers.authorization, origin: request.headers.origin })))
  await once(upstream.listen(0, '127.0.0.1'), 'listening')
  const proxy = createWebhookProxy(upstream.address().port)
  await once(proxy.listen(0, '127.0.0.1'), 'listening')
  try {
    const base = `http://127.0.0.1:${proxy.address().port}`
    const verification = '/api/telegram/verify?verify=' + 'f'.repeat(64)
    const cookie = 'tg_telegram_verification=' + 'a'.repeat(64)
    const publicRequest = await fetch(base + verification, {
      method: 'POST', headers: { cookie: 'tg_platform_session=admin; ' + cookie, authorization: 'Bearer fixture', origin: 'https://webhook.example.test' },
    })
    assert.deepEqual(await publicRequest.json(), { url: verification, cookie, origin: 'https://webhook.example.test' })
    assert.equal((await fetch(base + verification)).status, 200)
    for (const path of ['/captcha/playcaptcha.js', '/captcha/playcaptcha.css', '/captcha/telegram-proof.js', '/captcha/toys/duck.png']) {
      const res = await fetch(base + path, { headers: { cookie, authorization: 'Bearer fixture' } })
      assert.equal(res.status, 200)
      assert.deepEqual(await res.json(), { url: path })
    }
    assert.equal((await fetch(base + '/captcha/playcaptcha.js', {method:'POST'})).status, 404)
    for (const path of ['/api/moderation?verify=x', '/api/telegram/verify/', '/api/me', '/console/groups', '/captcha/captcha/playcaptcha.js', '/captcha/toys/other.png']) {
      assert.equal((await fetch(base + path)).status, 404)
    }
    assert.equal((await fetch(base + '/api/telegram/verify', {method: 'PUT'})).status, 404)
    assert.equal((await fetch(base + '/api/telegram/getdata', {method:'POST'})).status, 200)
    assert.equal((await fetch(base + '/api/health')).status, 200)
  } finally {
    proxy.closeAllConnections(); upstream.closeAllConnections(); proxy.close(); upstream.close()
  }
})
