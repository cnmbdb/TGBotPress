import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/storage/$')({
  server: { handlers: { GET: async ({ params }) => {
    const relative = params._splat || ''
    if (!/^news\/\d{8}\/[0-9a-f]+\.(png|jpg|gif|webp)$/.test(relative)) return new Response('Not found', { status: 404 })
    const { readFile, realpath } = await import('node:fs/promises')
    const path = await import('node:path')
    try {
      const root = await realpath(path.resolve(process.env.MEDIA_STORAGE_ROOT || '/legacy-storage/app/public'))
      const file = await realpath(path.join(root, relative))
      if (!file.startsWith(root + path.sep)) return new Response('Not found', { status: 404 })
      const data = await readFile(file)
      const ext = relative.split('.').pop()
      return new Response(data, { headers: { 'Content-Type': ext === 'jpg' ? 'image/jpeg' : `image/${ext}`, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' } })
    } catch { return new Response('Not found', { status: 404 }) }
  } } },
})
