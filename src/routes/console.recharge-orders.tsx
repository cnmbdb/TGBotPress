import { createFileRoute } from '@tanstack/react-router'
import { createGroupPluginPage } from '@/components/group-plugin-client'

export const Route = createFileRoute('/console/recharge-orders')({ ssr: false, component: createGroupPluginPage('recharge-orders') })
