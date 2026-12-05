import { useEffect, useState, type ComponentType } from 'react'
import * as React from 'react'
import * as JSXRuntime from 'react/jsx-runtime'
import * as Query from '@tanstack/react-query'
import * as Icons from 'lucide-react'
import * as AdminShell from '@/components/admin-shell'
import * as Locale from '@/components/locale-provider'
import * as Badge from '@/components/ui/badge'
import * as Button from '@/components/ui/button'
import * as Checkbox from '@/components/ui/checkbox'
import * as Dialog from '@/components/ui/dialog'
import * as Input from '@/components/ui/input'
import * as Select from '@/components/ui/select'
import * as Switch from '@/components/ui/switch'
import * as Table from '@/components/ui/table'
import * as Tabs from '@/components/ui/tabs'
import * as Textarea from '@/components/ui/textarea'
import * as Api from '@/lib/api'
import * as I18n from '@/lib/i18n'

const bridge = { 'react': React, 'react/jsx-runtime': JSXRuntime, '@tanstack/react-query': Query, 'lucide-react': Icons,
  '@/components/admin-shell': AdminShell, '@/components/locale-provider': Locale, '@/components/ui/badge': Badge,
  '@/components/ui/button': Button, '@/components/ui/checkbox': Checkbox, '@/components/ui/dialog': Dialog,
  '@/components/ui/input': Input, '@/components/ui/select': Select, '@/components/ui/switch': Switch,
  '@/components/ui/table': Table, '@/components/ui/tabs': Tabs, '@/components/ui/textarea': Textarea,
  '@/lib/api': Api, '@/lib/i18n': I18n }

export function PluginAdminPage({ plugin, page }: { plugin: 'energy'; page: string }) {
  const [component, setComponent] = useState<ComponentType | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setComponent(null)
    setError('')
    ;(globalThis as any).__TGBOTPRESS_PLUGIN_UI_V1__ = bridge
    async function load() {
      try {
        const info = await Api.api<{ version: string }>(`/api/plugin-admin-ui?plugin=${plugin}&info=1`)
        const url = `/api/plugin-admin-ui?plugin=${plugin}&version=${encodeURIComponent(info.version)}`
        const stylesheetUrl = `${url}&asset=css`
        if (!document.querySelector(`link[data-plugin-ui="${plugin}"][data-version="${info.version}"]`)) {
          const link = document.createElement('link')
          link.rel = 'stylesheet'; link.href = stylesheetUrl; link.dataset.pluginUi = plugin; link.dataset.version = info.version
          await new Promise<void>((resolve, reject) => { link.onload = () => resolve(); link.onerror = () => { link.remove(); reject(new Error('plugin_stylesheet_failed')) }; document.head.appendChild(link) })
          document.querySelectorAll(`link[data-plugin-ui="${plugin}"]`).forEach(old => { if (old !== link) old.remove() })
        }
        const module = await import(/* @vite-ignore */ url)
        const pageComponent = module[page.replaceAll('-', '_')]
        if (typeof pageComponent !== 'function') throw new Error('plugin_page_missing')
        if (active) setComponent(() => pageComponent)
      } catch { if (active) setError('插件页面加载失败，请刷新重试') }
    }
    void load()
    return () => { active = false }
  }, [plugin, page])
  if (error) return <div role="alert" className="p-6 text-sm text-destructive">{error}</div>
  if (!component) return <div role="status" className="p-6 text-sm text-muted-foreground">正在加载插件页面…</div>
  const Page = component
  return <Page />
}
