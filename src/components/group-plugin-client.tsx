import * as React from 'react'
import * as JSX from 'react/jsx-runtime'
import * as Query from '@tanstack/react-query'
import * as Icons from 'lucide-react'
import { AdminShell } from '@/components/admin-shell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { api, ApiError } from '@/lib/api'

export type GroupPluginPage = 'groups'|'users'|'recharge-orders'|'recharge-trades'|'moderation'
const ui={AdminShell,Button,Input,Select,SelectContent,SelectItem,SelectTrigger,SelectValue,Switch,Table,TableBody,TableCell,TableHead,TableHeader,TableRow,Textarea,Tabs,TabsContent,TabsList,TabsTrigger,Dialog,DialogContent,DialogFooter,DialogHeader,DialogTitle,api,ApiError}
const deps={React,JSX,Query,Icons}
type BrowserPlugin={loadPage:(d:typeof deps,h:typeof ui)=>React.ComponentType}
export function createGroupPluginPage(page: GroupPluginPage) {
  const asset='/api/plugins?groupsUi='+encodeURIComponent(page)
  return function GroupPluginPage() {
    React.useEffect(()=>{
      const link=document.createElement('link')
      link.rel='stylesheet'; link.href='/api/plugins?groupsUi=theme'
      document.head.append(link)
      return ()=>link.remove()
    },[])
    const loaded=Query.useQuery({
      queryKey:['groups-plugin-page',page],
      queryFn:async()=>{
        const mod=await import(/* @vite-ignore */ asset) as BrowserPlugin
        if(typeof mod.loadPage!=='function')throw new Error('invalid_groups_plugin_page')
        return {Page:mod.loadPage(deps,ui)}
      },
      retry:false,
      staleTime:Infinity,
    })
    if(loaded.data){const Page=loaded.data.Page;return <div className="tgbotpress-groups-plugin"><Page/></div>}
    return <div className="p-6 text-sm" role="status">{loaded.isError
      ? <><p>暂时无法加载群组插件页面，请确认已登录且有权限。</p><Button className="mt-2" variant="outline" onClick={()=>window.location.reload()}>刷新页面</Button></>
      : '正在加载群组插件…'}</div>
  }
}
