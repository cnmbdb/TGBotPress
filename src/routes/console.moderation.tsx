import { createFileRoute } from '@tanstack/react-router'
import { createGroupPluginPage } from '@/components/group-plugin-client'

export const Route = createFileRoute('/console/moderation')({ ssr: false, component: createGroupPluginPage('moderation') })
