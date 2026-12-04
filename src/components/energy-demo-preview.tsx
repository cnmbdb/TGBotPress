import { Badge } from '@/components/ui/badge'
import { energyDemoData, type EnergyDemoPage } from '@tgbotpress/plugin-energy/demo-data'

export function EnergyDemoPreview({ page }: { page: EnergyDemoPage }) {
  const examples = energyDemoData[page]
  return <section aria-label="能量插件随附演示数据" className="my-3 rounded-lg border border-dashed bg-muted/20 p-3 text-left">
    <header className="mb-3 flex flex-wrap items-center gap-2">
      <h2 className="text-xs font-semibold">能量示例数据</h2>
      <Badge variant="outline" className="text-[10px]">只读演示</Badge>
      <p className="text-[11px] text-muted-foreground">来自能量插件，不写入数据库，也不会调用机器人、供应商或链上操作。</p>
    </header>
    <div className="grid gap-2 sm:grid-cols-2">
      {examples.map(example => <article key={example.title} className="rounded-md border bg-card p-3">
        <h3 className="mb-2 text-xs font-medium">{example.title}</h3>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
          {example.fields.map(([label, value]) => <div key={label} className="min-w-0">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-all">{value}</dd>
          </div>)}
        </dl>
      </article>)}
    </div>
  </section>
}
