import { createFileRoute } from '@tanstack/react-router'
import { PluginAdminPage } from '@/components/plugin-admin-page'

export const Route = createFileRoute('/console/energy-packages')({ component: () => <PluginAdminPage plugin="energy" page="energy-packages" /> })
