import test from 'node:test'
import assert from 'node:assert/strict'
import { navigation } from './index.js'
const group = {type:'group', title:'交流', username:'hello_group'}
const channel = {type:'channel', title:'公告', username:'news_channel'}
test('navigation and search', () => {
  const entries = [group, channel, {...group, enabled:false}, {...group, username:'bad/path'}]
  assert.equal(navigation('/dh', entries).reply_markup.inline_keyboard.length, 2)
  assert.deepEqual(navigation('/nav 公告', entries).reply_markup.inline_keyboard, [[{text:'频道 · 公告',url:'https://t.me/news_channel'}]])
  assert.equal(navigation('/dh missing',entries).reply_markup, undefined)
  assert.equal(navigation('/other',entries), null)
})
