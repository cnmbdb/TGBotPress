import { createFileRoute } from '@tanstack/react-router'
import { PluginAdminPage } from '@/components/plugin-admin-page'

export const Route = createFileRoute('/console/energy-ai-trusteeship')({ component: () => <PluginAdminPage plugin="energy" page="energy-ai-trusteeship" /> })
