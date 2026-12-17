import { createServer, request as httpRequest } from 'node:http'
import { pathToFileURL } from 'node:url'

const listenPort = Number(process.env.WEBHOOK_PROXY_PORT || 8084)
const upstreamPort = Number(process.env.UPSTREAM_PORT || process.env.PORT || 8083)

export function createWebhookProxy(upstreamPort) {
return createServer((incoming, outgoing) => {
  const rawPath = (incoming.url || '/').split('?', 1)[0]
  const isWebhook = incoming.method === 'POST' && (rawPath === '/api/telegram/getdata' || rawPath === '/api/telegram/webhook')
  const isHealth = (incoming.method === 'GET' || incoming.method === 'HEAD') && rawPath === '/api/health'
  const isVerification = (incoming.method === 'GET' || incoming.method === 'POST') && rawPath === '/api/telegram/verify'
  const isClawAsset = (incoming.method === 'GET' || incoming.method === 'HEAD') &&
    /^\/captcha\/(?:playcaptcha\.(?:js|css)|telegram-proof\.js|toys\/(?:bear|bunny|cat|dino|duck|fox|frog|panda|penguin|puppy|unicorn|whale)\.png)$/.test(rawPath)
  if (!isWebhook && !isHealth && !isVerification && !isClawAsset) {
    outgoing.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
    outgoing.end('Not Found')
    return
  }
  const headers = { ...incoming.headers, host: `127.0.0.1:${upstreamPort}` }
  if (isVerification || isClawAsset) {
    // The public ingress must never forward an administrator session or authorization.
    delete headers.authorization
    const session = incoming.headers.cookie?.split(';').map(value => value.trim()).find(value => /^tg_telegram_verification=[a-f0-9]{64}$/.test(value))
    if (isVerification && session) headers.cookie = session
    else delete headers.cookie
  }
  const upstream = httpRequest({
    hostname: '127.0.0.1',
    port: upstreamPort,
    path: incoming.url || '/',
    method: incoming.method,
    headers,
  }, response => {
    outgoing.writeHead(response.statusCode || 502, response.headers)
    response.pipe(outgoing)
  })
  upstream.on('error', error => {
    if (!outgoing.headersSent) outgoing.writeHead(502, { 'content-type': 'application/json' })
    outgoing.end(JSON.stringify({ message: 'Webhook upstream unavailable' }))
    console.error('webhook proxy upstream error:', error.message)
  })
  incoming.pipe(upstream)
})

}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createWebhookProxy(upstreamPort).listen(listenPort, '0.0.0.0', () => console.log(`Webhook proxy listening on ${listenPort} -> ${upstreamPort}`))
}
