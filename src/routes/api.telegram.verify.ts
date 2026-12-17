import { createFileRoute } from '@tanstack/react-router'

const verify = async ({ request }: { request: Request }) =>
  (await import('../server/moderation-verification-api.server')).publicTelegramVerificationApi(request)

export const Route = createFileRoute('/api/telegram/verify')({
  server: { handlers: { GET: verify, POST: verify } },
})
