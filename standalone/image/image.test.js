import test from 'node:test'
import assert from 'node:assert/strict'
import { generateImage, handleMessage } from './src/index.js'
const config = { baseURL: 'https://relay.example/v1/', apiKey: 'test', model: 'demo' }
const response = item => Response.json({ data: [item] })
test('relay path, authorization and base64', async () => {
  const bytes = await generateImage(config, '海', (url, init) => {
    assert.equal(url.href, 'https://relay.example/v1/images/generations')
    assert.equal(init.headers.authorization, 'Bearer test')
    assert.deepEqual(JSON.parse(init.body), { model: 'demo', prompt: '海', n: 1 })
    return response({ b64_json: 'YWJj' })
  })
  assert.equal(bytes.toString(), 'abc')
})
test('reject insecure endpoint, bad response and provider error', async () => {
  await assert.rejects(generateImage({...config, baseURL:'http://relay.example'}, 'a'), /config_invalid/)
  await assert.rejects(generateImage(config, 'a', () => response({url:'file:///tmp/a'})), /response_invalid/)
  await assert.rejects(generateImage(config, 'a', () => new Response('private', {status:429})), /image_http_429/)
})
test('private command requires authorization before spending', async () => {
  let calls = 0
  const msg = {text:'/image 海', chat:{type:'private'}, from:{id:1}}
  const ctx = {config, authorize:()=>false, reply:()=>{}, request:()=>{
    calls++
    return response({url:'https://cdn.example/a'})
  }}
  await handleMessage(msg, ctx)
  assert.equal(calls, 0)
  let photo
  await handleMessage(msg, {...ctx, authorize:()=>true, sendPhoto:value=>{photo=value}})
  assert.equal(photo, 'https://cdn.example/a')
  assert.equal(calls, 1)
})
