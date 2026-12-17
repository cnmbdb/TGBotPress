import { createFileRoute } from '@tanstack/react-router'

const verify = async ({ request }: { request: Request }) => {
  const api = await import('../server/moderation-verification-api.server')
  const asset = new URL(request.url).searchParams.get('asset')
  return asset !== null ? api.verificationAsset(request, asset) : api.publicTelegramVerificationApi(request)
}

export const Route = createFileRoute('/api/telegram/verify')({
  server: { handlers: { GET: verify, HEAD: verify, POST: verify } },
})
