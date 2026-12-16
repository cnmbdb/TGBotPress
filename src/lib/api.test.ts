import assert from 'node:assert/strict'
import { test } from 'node:test'
import { api, ApiError } from './api'

test('HTML gateway response is displayed as a typed status error, not a JSON parser failure', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<!doctype html><p>gateway</p>', {status: 502, headers: {'content-type':'text/html'}}))
  await assert.rejects(api('/api/plugins', {method:'POST'}), error => error instanceof ApiError && error.status === 502 && /HTTP 502/.test(error.message))
})

test('application error JSON is preserved without trying to render an upstream page', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({message:'插件更新准备失败，当前版本未更改'}, {status:424}))
  await assert.rejects(api('/api/plugins', {method:'POST'}), error => error instanceof ApiError && error.status === 424 && error.message.includes('当前版本未更改'))
})

test('a redirected HTML login page is treated as an expired admin session', async t => {
  const html = new Response('<!doctype html>', {headers:{'content-type':'text/html'}})
  Object.defineProperty(html,'redirected',{value:true})
  t.mock.method(globalThis,'fetch',async()=>html)
  await assert.rejects(api('/api/plugins'), error => error instanceof ApiError && error.status === 401 && error.message.includes('重新验证'))
})
