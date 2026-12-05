import { useLocale } from '@/components/locale-provider'
import { formatLocaleDate, formatLocaleDateTime, formatLocaleNumber } from '@/lib/i18n'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Copy, ImagePlus, Pencil, Plus, RefreshCw, Search, Trash2, Zap } from 'lucide-react'
import { AdminShell, type AdminUser } from '@/components/admin-shell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { api, ApiError } from '@/lib/api'

type Row = { rid: number; bot_rid: number; bot_firstname: string | null; bot_username: string | null; package_type: number; package_name: string; energy_amount: number; energy_day: number; energy_day_label: string; trx_price: string; usdt_price: string; agent_trx_price: string; status: number; enabled: boolean; seq_sn: number; show_notes: string | null; package_pic: string | null; create_time: string | null; update_time: string | null }
type Bot = { rid: number; bot_firstname: string | null; bot_username: string | null }
type Data = { rows: Row[]; total: number; page: number; pageSize: number; canAdd: boolean; canEdit: boolean; canDelete: boolean; canChangeStatus: boolean; canCopy: boolean; canBatchDelete: boolean }
type Form = { botRid: string; packageName: string; energyAmount: string; energyDay: string; trxPrice: string; usdtPrice: string; agentTrxPrice: string; seqSn: string; showNotes: string }
type Payload = { action: 'create' | 'update'; rid?: number; bot_rid: number; package_type: 1; package_name: string; energy_amount: number; energy_day: number; trx_price: string; usdt_price: string; agent_trx_price: string; seq_sn: number; show_notes: string }
type Intent = { kind: 'status'; row: Row; enabled: boolean } | { kind: 'delete'; row: Row } | { kind: 'copy'; sourceBotRid: number; targetBotRid: number } | { kind: 'batch-delete'; botRid: number }
const blank: Form = { botRid: '', packageName: '', energyAmount: '65000', energyDay: '0', trxPrice: '0.10', usdtPrice: '0.00', agentTrxPrice: '0.00', seqSn: '0', showNotes: '' }


function EnergyPackagesPage() {
  useLocale()
  const client = useQueryClient()
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<AdminUser>('/api/me'), retry: false, staleTime: 60_000 })
  const logout = useMutation({ mutationFn: () => api('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }), onSuccess: () => { client.clear(); window.location.assign('/console/home') } })
  const [draft, setDraft] = useState(''), [search, setSearch] = useState(''), [botFilter, setBotFilter] = useState('all'), [page, setPage] = useState(1), [pageSize, setPageSize] = useState(15)
  const [editor, setEditor] = useState<'create' | Row | null>(null), [form, setForm] = useState<Form>(blank), [image, setImage] = useState<File | null>(null)
  const [intent, setIntent] = useState<Intent | null>(null), [sourceBot, setSourceBot] = useState(''), [targetBot, setTargetBot] = useState(''), [batchBot, setBatchBot] = useState(''), [feedback, setFeedback] = useState('')
  const query = useQuery({ queryKey: ['energy-packages', page, pageSize, search, botFilter], queryFn: () => api<Data>('/api/energy-packages?' + new URLSearchParams({ page: String(page), pageSize: String(pageSize), search, botRid: botFilter })), enabled: !!me.data, retry: false })
  const bots = useQuery({ queryKey: ['energy-package-bots'], queryFn: () => api<{ bots: Bot[] }>('/api/energy-packages?action=options'), enabled: !!me.data, retry: false, staleTime: 60_000 })
  type ActionBody = Payload | { action: 'status'; rid: number; enabled: boolean } | { action: 'delete'; rid: number } | { action: 'copy'; sourceBotRid: number; targetBotRid: number } | { action: 'batch-delete'; botRid: number }
  const mutation = useMutation({
    mutationFn: async ({ body, file }: { body: ActionBody; file?: File }) => {
      if (file) { const data = new FormData(); data.set('payload', JSON.stringify(body)); data.set('thumb', file); return api<{ message: string }>('/api/energy-packages', { method: 'POST', body: data }) }
      return api<{ message: string }>('/api/energy-packages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    },
    onSuccess: async result => { setFeedback(result.message); setEditor(null); setIntent(null); setImage(null); await client.invalidateQueries({ queryKey: ['energy-packages'] }) },
  })
  if (me.isPending) return <div className="flex min-h-screen items-center justify-center"><RefreshCw className="size-4 animate-spin text-muted-foreground" aria-label="正在加载" /></div>
  if (!me.data) return <main className="flex min-h-screen items-center justify-center p-4"><section className="w-full max-w-sm space-y-4 rounded-xl bg-card p-6 shadow-sm"><div className="flex items-center gap-2 text-sm font-semibold"><Zap className="size-4" />TGBotPress</div><h1 className="text-base font-semibold">登录管理后台</h1><Button asChild className="w-full"><a href="/api/auth/start?destination=energyPackages">管理员登录</a></Button></section></main>
  const total = query.data?.total || 0, pages = Math.max(1, Math.ceil(total / pageSize))
  const openCreate = () => { mutation.reset(); setForm({ ...blank, botRid: bots.data?.bots[0] ? String(bots.data.bots[0].rid) : '' }); setImage(null); setEditor('create') }
  const openEdit = (row: Row) => { mutation.reset(); setForm({ botRid: String(row.bot_rid), packageName: row.package_name, energyAmount: String(row.energy_amount), energyDay: String(row.energy_day), trxPrice: row.trx_price, usdtPrice: row.usdt_price || '0.00', agentTrxPrice: row.agent_trx_price, seqSn: String(row.seq_sn), showNotes: row.show_notes || '' }); setImage(null); setEditor(row) }
  const save = () => {
    if (!editor || !form.botRid || !form.packageName.trim() || Number(form.energyAmount) < 65000 || Number(form.trxPrice) <= 0) return
    const body: Payload = { action: editor === 'create' ? 'create' : 'update', ...(editor === 'create' ? {} : { rid: editor.rid }), bot_rid: Number(form.botRid), package_type: 1, package_name: form.packageName.trim(), energy_amount: Number(form.energyAmount), energy_day: Number(form.energyDay), trx_price: form.trxPrice.trim(), usdt_price: form.usdtPrice.trim() || '0', agent_trx_price: form.agentTrxPrice.trim() || '0', seq_sn: Number(form.seqSn || 0), show_notes: form.showNotes.trim() }
    mutation.mutate({ body, file: image || undefined })
  }
  const applyIntent = () => { if (!intent) return; mutation.mutate({ body: intent.kind === 'status' ? { action: 'status', rid: intent.row.rid, enabled: intent.enabled } : intent.kind === 'delete' ? { action: 'delete', rid: intent.row.rid } : intent.kind === 'copy' ? { action: 'copy', sourceBotRid: intent.sourceBotRid, targetBotRid: intent.targetBotRid } : { action: 'batch-delete', botRid: intent.botRid } }) }
  const botLabel = (bot: Bot) => `${bot.bot_firstname || `机器人 #${bot.rid}`}${bot.bot_username ? ` (@${bot.bot_username})` : ''}`
  return <AdminShell user={me.data} title="能量套餐" activeRoute="admin.energy.package.index" onRefresh={() => query.refetch()} onLogout={() => logout.mutate()}>
    <main className="space-y-3 p-3 sm:p-4">
      <form className="flex flex-wrap items-center gap-2 rounded-xl bg-card p-3" onSubmit={event => { event.preventDefault(); setSearch(draft.trim()); setPage(1) }}>
        <Select value={botFilter} onValueChange={value => { setBotFilter(value); setPage(1) }}><SelectTrigger className="h-9 w-52 text-xs"><SelectValue placeholder="全部机器人" /></SelectTrigger><SelectContent><SelectItem value="all">全部机器人</SelectItem>{bots.data?.bots.map(bot => <SelectItem key={bot.rid} value={String(bot.rid)}>{botLabel(bot)}</SelectItem>)}</SelectContent></Select>
        <div className="relative min-w-40 flex-1"><Search className="absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" /><Input value={draft} onChange={event => setDraft(event.target.value)} maxLength={50} placeholder="搜索套餐名称" className="h-9 pl-8 text-xs" /></div>
        <Button size="sm" className="h-9"><Search className="mr-1 size-3.5" />搜索</Button><Button type="button" variant="outline" size="icon" className="size-9" aria-label="刷新" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw className={query.isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} /></Button>
        {query.data?.canAdd && <Button type="button" size="sm" className="h-9" onClick={openCreate}><Plus className="mr-1 size-3.5" />添加套餐</Button>}
        {query.data?.canCopy && <Button type="button" size="sm" variant="outline" className="h-9" onClick={() => { mutation.reset(); setSourceBot(''); setTargetBot(''); setIntent({ kind: 'copy', sourceBotRid: 0, targetBotRid: 0 }) }}><Copy className="mr-1 size-3.5" />复制套餐</Button>}
        {query.data?.canBatchDelete && <Button type="button" size="sm" variant="outline" className="h-9 text-destructive" onClick={() => { mutation.reset(); setBatchBot(''); setIntent({ kind: 'batch-delete', botRid: 0 }) }}>批量删除</Button>}
      </form>
      {query.error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">{query.error instanceof ApiError ? query.error.message : '加载失败，请重试'}</div>}
      <section className="overflow-hidden rounded-xl bg-card">
        <header className="flex h-11 items-center justify-between border-b px-3"><h1 className="flex items-center gap-2 text-sm font-semibold"><Zap className="size-4 text-muted-foreground" />能量套餐</h1><span className="text-xs text-muted-foreground">共 {total} 条</span></header>
        <div className="hidden overflow-x-auto md:block"><Table className="min-w-[1100px]"><TableHeader><TableRow>{['ID', '机器人', '套餐', '数量', '期限', 'TRX 售价', 'USDT 售价', '代理售价', '排序', '状态', '创建时间', '修改时间', '操作'].map(label => <TableHead key={label} className="h-9 px-3">{label}</TableHead>)}</TableRow></TableHeader>
          <TableBody>{query.isPending ? <TableRow><TableCell colSpan={13} className="h-20 text-center text-xs text-muted-foreground">加载中…</TableCell></TableRow> : query.data?.rows.length ? query.data.rows.map(row => <TableRow key={row.rid}>
            <TableCell className="px-3 py-2 font-mono text-xs">#{row.rid}</TableCell><TableCell className="max-w-36 px-3 py-2 text-xs"><div className="truncate">{row.bot_firstname || `机器人 #${row.bot_rid}`}</div><div className="truncate text-muted-foreground">{row.bot_username ? `@${row.bot_username}` : '—'}</div></TableCell>
            <TableCell className="max-w-52 px-3 py-2"><div className="flex items-center gap-2">{row.package_pic && <img src={row.package_pic} alt="" className="size-8 rounded-md object-cover" />}<div className="min-w-0"><div className="truncate text-xs font-medium">{row.package_name}</div><div className="text-[10px] text-muted-foreground">能量</div></div></div></TableCell>
            <TableCell className="whitespace-nowrap px-3 py-2 font-mono text-xs">{formatLocaleNumber(row.energy_amount)}</TableCell><TableCell className="whitespace-nowrap px-3 py-2 text-xs">{row.energy_day_label}</TableCell><TableCell className="whitespace-nowrap px-3 py-2 font-mono text-xs">{row.trx_price}</TableCell><TableCell className="whitespace-nowrap px-3 py-2 font-mono text-xs">{row.usdt_price}</TableCell><TableCell className="whitespace-nowrap px-3 py-2 font-mono text-xs">{row.agent_trx_price}</TableCell><TableCell className="px-3 py-2 text-xs">{row.seq_sn}</TableCell>
            <TableCell className="px-3 py-2">{query.data.canChangeStatus ? <div className="flex items-center gap-2"><Switch checked={row.enabled} aria-label={`${row.package_name}状态`} onCheckedChange={enabled => { mutation.reset(); setIntent({ kind: 'status', row, enabled }) }} /><span className={`text-[11px] ${row.enabled ? 'text-emerald-700' : 'text-muted-foreground'}`}>{row.enabled ? '开启' : '关闭'}</span></div> : <span className="text-xs">{row.enabled ? '开启' : '关闭'}</span>}</TableCell>
            <TableCell className="whitespace-nowrap px-3 py-2 text-xs">{row.create_time || '—'}</TableCell><TableCell className="whitespace-nowrap px-3 py-2 text-xs">{row.update_time || '—'}</TableCell><TableCell className="px-3 py-2"><div className="flex items-center gap-1">{query.data.canEdit && <Button size="icon" variant="ghost" className="size-7" aria-label="编辑套餐" onClick={() => openEdit(row)}><Pencil className="size-3.5" /></Button>}{query.data.canDelete && <Button size="icon" variant="ghost" className="size-7 text-destructive hover:text-destructive" aria-label="删除套餐" onClick={() => { mutation.reset(); setIntent({ kind: 'delete', row }) }}><Trash2 className="size-3.5" /></Button>}</div></TableCell>
          </TableRow>) : <TableRow><TableCell colSpan={13} className="h-20 text-center text-xs text-muted-foreground">暂无能量套餐</TableCell></TableRow>}</TableBody>
        </Table></div>
        <div className="divide-y md:hidden">
          {query.isPending ? <p className="py-8 text-center text-xs text-muted-foreground">加载中…</p> : query.data?.rows.length ? query.data.rows.map(row => <EnergyPackageMobileCard key={row.rid} row={row} canChangeStatus={!!query.data?.canChangeStatus} canEdit={!!query.data?.canEdit} canDelete={!!query.data?.canDelete} onStatus={enabled => { mutation.reset(); setIntent({ kind: 'status', row, enabled }) }} onEdit={() => openEdit(row)} onDelete={() => { mutation.reset(); setIntent({ kind: 'delete', row }) }} />) : <p className="py-8 text-center text-xs text-muted-foreground">暂无能量套餐</p>}
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2"><span className="text-xs text-muted-foreground">第 {page} / {pages} 页</span><div className="flex items-center gap-1.5"><Select value={String(pageSize)} onValueChange={value => { setPageSize(Number(value)); setPage(1) }}><SelectTrigger className="h-8 w-24 text-xs"><SelectValue /></SelectTrigger><SelectContent>{[10, 15, 20, 30, 50, 100].map(size => <SelectItem key={size} value={String(size)} className="text-xs">{size} 条/页</SelectItem>)}</SelectContent></Select><Button variant="outline" size="icon" className="size-8" aria-label="上一页" disabled={page <= 1 || query.isFetching} onClick={() => setPage(value => value - 1)}><ChevronLeft className="size-3.5" /></Button><Button variant="outline" size="icon" className="size-8" aria-label="下一页" disabled={page >= pages || query.isFetching} onClick={() => setPage(value => value + 1)}><ChevronRight className="size-3.5" /></Button></div></footer>
      </section>
    </main>
    <Dialog open={!!editor} onOpenChange={open => { if (!open) { setEditor(null); setImage(null); mutation.reset() } }}><DialogContent aria-describedby={undefined} className="max-w-xl"><DialogHeader><DialogTitle className="text-base">{editor === 'create' ? '添加能量套餐' : '编辑能量套餐'}</DialogTitle></DialogHeader>
      <form id="energy-package-form" className="grid gap-3 sm:grid-cols-2" onSubmit={event => { event.preventDefault(); save() }}>
        <label className="space-y-1 text-xs"><span>机器人</span><Select value={form.botRid} onValueChange={value => setForm({ ...form, botRid: value })}><SelectTrigger className="h-9 text-xs"><SelectValue placeholder="选择机器人" /></SelectTrigger><SelectContent>{bots.data?.bots.map(bot => <SelectItem key={bot.rid} value={String(bot.rid)}>{botLabel(bot)}</SelectItem>)}</SelectContent></Select></label>
        <label className="space-y-1 text-xs"><span>套餐类型</span><Input value="能量" disabled className="h-9 text-xs" /></label>
        <label className="space-y-1 text-xs sm:col-span-2"><span>套餐名称</span><Input required maxLength={50} value={form.packageName} onChange={event => setForm({ ...form, packageName: event.target.value })} className="h-9 text-xs" /></label>
        {editor && editor !== 'create' && <label className="space-y-1 text-xs sm:col-span-2"><span>套餐图片</span><div className="flex items-center gap-2"><label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border px-3 text-xs"><ImagePlus className="size-3.5" />{image?.name || '选择图片'}<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr-only" onChange={event => setImage(event.target.files?.[0] || null)} /></label>{image && <span className="truncate text-muted-foreground">{(image.size / 1024 / 1024).toFixed(1)} MB</span>}{editor.package_pic && <a className="text-primary underline" href={editor.package_pic} target="_blank" rel="noreferrer">查看当前图片</a>}</div></label>}
        <label className="space-y-1 text-xs"><span>能量数量（≥ 65000）</span><Input type="number" min={65000} step={1} required value={form.energyAmount} onChange={event => setForm({ ...form, energyAmount: event.target.value })} className="h-9 font-mono text-xs" /></label>
        <label className="space-y-1 text-xs"><span>套餐期限</span><Select value={form.energyDay} onValueChange={value => setForm({ ...form, energyDay: value })}><SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="0">1 小时</SelectItem><SelectItem value="1">1 天</SelectItem><SelectItem value="3">3 天</SelectItem></SelectContent></Select></label>
        <label className="space-y-1 text-xs"><span>TRX 售价（大于 0）</span><Input type="number" min="0.01" step="0.01" required value={form.trxPrice} onChange={event => setForm({ ...form, trxPrice: event.target.value })} className="h-9 font-mono text-xs" /></label>
        <label className="space-y-1 text-xs"><span>USDT 售价（0 表示不开放）</span><Input type="number" min="0" step="0.01" value={form.usdtPrice} onChange={event => setForm({ ...form, usdtPrice: event.target.value })} className="h-9 font-mono text-xs" /></label>
        <label className="space-y-1 text-xs"><span>代理 TRX 售价</span><Input type="number" min="0" step="0.01" value={form.agentTrxPrice} onChange={event => setForm({ ...form, agentTrxPrice: event.target.value })} className="h-9 font-mono text-xs" /></label>
        <label className="space-y-1 text-xs"><span>排序</span><Input type="number" min="0" step="1" value={form.seqSn} onChange={event => setForm({ ...form, seqSn: event.target.value })} className="h-9 font-mono text-xs" /></label>
        <label className="space-y-1 text-xs sm:col-span-2"><span>显示说明</span><Textarea maxLength={1000} value={form.showNotes} onChange={event => setForm({ ...form, showNotes: event.target.value })} className="min-h-20 text-xs" /></label>
        {mutation.error && editor && <p role="alert" className="text-xs text-destructive sm:col-span-2">{mutation.error instanceof ApiError ? mutation.error.message : '保存失败，请重试'}</p>}
      </form><DialogFooter><Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => { setEditor(null); setImage(null) }}>取消</Button><Button size="sm" type="submit" form="energy-package-form" disabled={mutation.isPending || !form.botRid || !form.packageName.trim() || Number(form.energyAmount) < 65000 || Number(form.trxPrice) <= 0}>{mutation.isPending ? '保存中…' : '保存'}</Button></DialogFooter>
    </DialogContent></Dialog>
    <Dialog open={!!intent} onOpenChange={open => { if (!open) { setIntent(null); mutation.reset() } }}><DialogContent aria-describedby={undefined} className="max-w-sm">
      <DialogHeader><DialogTitle className="text-base">{intent?.kind === 'copy' ? '覆盖复制套餐' : intent?.kind === 'batch-delete' ? '批量删除套餐' : intent?.kind === 'delete' ? '删除能量套餐' : intent?.enabled ? '启用能量套餐' : '关闭能量套餐'}</DialogTitle></DialogHeader>
      {intent?.kind === 'copy' && <div className="space-y-2"><label className="block space-y-1 text-xs"><span>来源机器人</span><Select value={sourceBot} onValueChange={setSourceBot}><SelectTrigger className="h-9 text-xs"><SelectValue placeholder="选择来源" /></SelectTrigger><SelectContent>{bots.data?.bots.map(bot => <SelectItem key={bot.rid} value={String(bot.rid)}>{botLabel(bot)}</SelectItem>)}</SelectContent></Select></label><label className="block space-y-1 text-xs"><span>覆盖机器人</span><Select value={targetBot} onValueChange={setTargetBot}><SelectTrigger className="h-9 text-xs"><SelectValue placeholder="选择目标" /></SelectTrigger><SelectContent>{bots.data?.bots.map(bot => <SelectItem key={bot.rid} value={String(bot.rid)}>{botLabel(bot)}</SelectItem>)}</SelectContent></Select></label><p className="text-xs text-destructive">目标机器人的现有能量套餐将全部被替换。</p></div>}
      {intent?.kind === 'batch-delete' && <div className="space-y-2"><label className="block space-y-1 text-xs"><span>机器人</span><Select value={batchBot} onValueChange={setBatchBot}><SelectTrigger className="h-9 text-xs"><SelectValue placeholder="选择机器人" /></SelectTrigger><SelectContent>{bots.data?.bots.map(bot => <SelectItem key={bot.rid} value={String(bot.rid)}>{botLabel(bot)}</SelectItem>)}</SelectContent></Select></label><p className="text-xs text-destructive">将删除该机器人的全部能量套餐。</p></div>}
      {intent?.kind === 'delete' && <p className="text-xs">{intent.row.package_name}</p>}{intent?.kind === 'status' && <p className="text-xs">{intent.row.package_name}</p>}
      {mutation.error && intent && <p role="alert" className="text-xs text-destructive">{mutation.error instanceof ApiError ? mutation.error.message : '操作失败，请重试'}</p>}
      <DialogFooter><Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => { setIntent(null); mutation.reset() }}>取消</Button><Button size="sm" variant={intent?.kind === 'delete' || intent?.kind === 'batch-delete' || intent?.kind === 'copy' ? 'destructive' : 'default'} disabled={mutation.isPending || (intent?.kind === 'copy' && (!sourceBot || !targetBot)) || (intent?.kind === 'batch-delete' && !batchBot)} onClick={() => {
        if (!intent) return
        const body: ActionBody = intent.kind === 'copy' ? { action: 'copy', sourceBotRid: Number(sourceBot), targetBotRid: Number(targetBot) } : intent.kind === 'batch-delete' ? { action: 'batch-delete', botRid: Number(batchBot) } : intent.kind === 'status' ? { action: 'status', rid: intent.row.rid, enabled: intent.enabled } : { action: 'delete', rid: intent.row.rid }
        mutation.mutate({ body })
      }}>{mutation.isPending ? '处理中…' : '确认执行'}</Button></DialogFooter>
    </DialogContent></Dialog>
    <Dialog open={!!feedback} onOpenChange={open => { if (!open) setFeedback('') }}><DialogContent aria-describedby={undefined} className="max-w-sm"><DialogHeader><DialogTitle className="text-base">{feedback}</DialogTitle></DialogHeader><DialogFooter><Button size="sm" onClick={() => setFeedback('')}>确定</Button></DialogFooter></DialogContent></Dialog>
  </AdminShell>
}

function EnergyPackageMobileCard({row, canChangeStatus, canEdit, canDelete, onStatus, onEdit, onDelete}: {row: Row; canChangeStatus: boolean; canEdit: boolean; canDelete: boolean; onStatus: (enabled: boolean) => void; onEdit: () => void; onDelete: () => void}) {
  return <article className="space-y-3 p-3">
    <div className="flex items-start gap-3">
      {row.package_pic ? <img src={row.package_pic} alt="" className="size-10 shrink-0 rounded-md object-cover" /> : <div className="grid size-10 shrink-0 place-items-center rounded-md bg-muted text-xs text-muted-foreground">能量</div>}
      <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{row.package_name}</div><div className="mt-0.5 truncate text-xs text-muted-foreground">{row.bot_firstname || `机器人 #${row.bot_rid}`} · {row.bot_username ? `@${row.bot_username}` : '—'}</div><div className="mt-0.5 font-mono text-[10px] text-muted-foreground">#{row.rid}</div></div>
      {canChangeStatus ? <Switch checked={row.enabled} aria-label={`${row.package_name}状态`} onCheckedChange={onStatus} /> : <span className={`rounded-full px-2 py-1 text-[10px] ${row.enabled ? 'bg-emerald-500/10 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>{row.enabled ? '开启' : '关闭'}</span>}
    </div>
    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs"><div><dt className="text-muted-foreground">能量 / 期限</dt><dd className="mt-0.5 font-mono">{formatLocaleNumber(row.energy_amount)} · {row.energy_day_label}</dd></div><div><dt className="text-muted-foreground">排序</dt><dd className="mt-0.5">{row.seq_sn}</dd></div><div><dt className="text-muted-foreground">TRX / USDT</dt><dd className="mt-0.5 font-mono">{row.trx_price} / {row.usdt_price}</dd></div><div><dt className="text-muted-foreground">代理售价</dt><dd className="mt-0.5 font-mono">{row.agent_trx_price}</dd></div><div><dt className="text-muted-foreground">创建时间</dt><dd className="mt-0.5">{row.create_time || '—'}</dd></div><div><dt className="text-muted-foreground">修改时间</dt><dd className="mt-0.5">{row.update_time || '—'}</dd></div></dl>
    {(canEdit || canDelete) && <div className="flex gap-2 border-t pt-2">{canEdit && <Button size="sm" variant="outline" className="h-8 flex-1" onClick={onEdit}><Pencil className="mr-1 size-3.5"/>编辑</Button>}{canDelete && <Button size="sm" variant="outline" className="h-8 flex-1 text-destructive hover:text-destructive" onClick={onDelete}><Trash2 className="mr-1 size-3.5"/>删除</Button>}</div>}
  </article>
}

export default EnergyPackagesPage
