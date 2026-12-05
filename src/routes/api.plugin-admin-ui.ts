import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/plugin-admin-ui')({ server: { handlers: {
  GET: async ({ request }) => (await import('../server/plugin-admin-ui.server')).pluginAdminUi(request),
} } })
