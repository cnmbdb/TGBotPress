import { createFileRoute } from '@tanstack/react-router'
import { PluginAdminPage } from '@/components/plugin-admin-page'

export const Route = createFileRoute('/console/energy-platform-bots')({ component: () => <PluginAdminPage plugin="energy" page="energy-platform-bots" /> })
