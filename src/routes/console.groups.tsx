import { createFileRoute } from '@tanstack/react-router'
import { createGroupPluginPage } from '@/components/group-plugin-client'

export const Route = createFileRoute('/console/groups')({ ssr: false, component: createGroupPluginPage('groups') })
