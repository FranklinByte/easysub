import { ChevronDown, ChevronsDownUp, ChevronsUpDown, PieChart } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Category, Insights, Subscription } from '@/api/types'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState, Skeleton, Tip } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { cycleSuffix, displayName, money } from '@/lib/format'
import { UNCATEGORIZED, type CategoryDetail } from './types'

/** 按分类的月支出：排序横条（一个颜色），点开看这个分类里的订阅 */
export function CategoryCard({ insights, detail, ranking, cats, loading }: {
  insights?: Insights
  detail?: CategoryDetail
  /** /ranking 的结果：amount_in_base 是月成本 */
  ranking?: Subscription[]
  cats: Category[]
  loading: boolean
}) {
  const [open, setOpen] = useState<Set<string>>(new Set())
  const base = insights?.base_currency || 'CNY'
  const rows = insights?.breakdown || []
  const max = Math.max(...rows.map((r) => r.monthly), 0.01)

  const lookup = useMemo(() => {
    const byId = new Map(cats.map((c) => [c.id, c]))
    const byName = new Map(cats.map((c) => [c.name, c]))
    const nameOf = (s: Subscription) => (s.category_id != null && byId.get(s.category_id)?.name) || UNCATEGORIZED
    const subsBy = new Map<string, Subscription[]>()
    for (const s of ranking || []) {
      const k = nameOf(s)
      if (!subsBy.has(k)) subsBy.set(k, [])
      subsBy.get(k)!.push(s)
    }
    return {
      icon: (name: string) => byName.get(name)?.icon || (name === UNCATEGORIZED ? '📁' : null),
      subs: (name: string) => subsBy.get(name) || [],
      count: (name: string) => detail?.recurring.find((r) => r.category === name)?.count,
      oneTime: (name: string) => detail?.one_time.find((r) => r.category === name),
    }
  }, [cats, ranking, detail])

  if (loading) return <Skeleton className="h-[372px] rounded-[var(--radius-card)]" />

  const toggle = (k: string) => setOpen((prev) => {
    const next = new Set(prev)
    if (next.has(k)) next.delete(k)
    else next.add(k)
    return next
  })
  const allOpen = rows.length > 0 && rows.every((r) => open.has(r.category))

  return (
    <Card className="min-w-0">
      <CardHeader
        title="分类支出"
        desc={rows.length ? `${rows.length} 个分类，每月 ${money(insights?.monthly_total, base)}` : undefined}
        action={rows.length > 1 ? (
          <Tip content={allOpen ? '全部收起' : '全部展开'}>
            <Button variant="ghost" size="icon-sm" aria-label={allOpen ? '全部收起' : '全部展开'}
              onClick={() => setOpen(allOpen ? new Set() : new Set(rows.map((r) => r.category)))}>
              {allOpen ? <ChevronsDownUp className="size-4" /> : <ChevronsUpDown className="size-4" />}
            </Button>
          </Tip>
        ) : undefined}
      />
      {rows.length === 0 ? (
        <EmptyState icon={<PieChart />} title="还没有周期订阅" desc="添加订阅并选好分类后，这里会按分类汇总每月支出" />
      ) : (
        <div className="space-y-1 px-3 pb-4">
          {rows.map((r) => {
            const expanded = open.has(r.category)
            const subs = lookup.subs(r.category)
            const count = lookup.count(r.category) ?? subs.length
            const ot = lookup.oneTime(r.category)
            const icon = lookup.icon(r.category)
            return (
              <div key={r.category} className={cn('rounded-[var(--radius-card)] transition-colors', expanded ? 'bg-surface-2' : 'hover:bg-surface-2/60')}>
                <button
                  type="button"
                  onClick={() => toggle(r.category)}
                  aria-expanded={expanded}
                  className="block w-full rounded-[var(--radius-card)] px-2.5 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <div className="flex items-center gap-2 text-[14px]">
                    {icon && <span className="w-4 shrink-0 text-center text-[14px] leading-none" aria-hidden>{icon}</span>}
                    <span className="min-w-0 truncate text-soft">{displayName(r.category)}</span>
                    <span className="num shrink-0 text-[12px] text-faint">{count} 个</span>
                    <span className="flex-1" />
                    <span className="num shrink-0 text-fg">{money(r.monthly, base)}</span>
                    <span className="num w-11 shrink-0 text-right text-[12px] text-faint">{r.percent}%</span>
                    <ChevronDown className={cn('size-3.5 shrink-0 text-faint transition-transform', expanded && 'rotate-180')} />
                  </div>
                  <Tip content={`${displayName(r.category)}：每月 ${money(r.monthly, base)}，占 ${r.percent}%`}>
                    <div className="mt-1.5 h-1.5 rounded-full bg-surface-3">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(1, (r.monthly / max) * 100)}%` }} />
                    </div>
                  </Tip>
                </button>
                {expanded && (
                  <div className="animate-fade-in px-2.5 pt-1 pb-3">
                    <div className="mb-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[12.5px] text-muted">
                      <span>每年约 <span className="num text-soft">{money(Math.round(r.monthly * 12 * 100) / 100, base)}</span></span>
                      {count > 0 && <span>平均每个 <span className="num text-soft">{money(Math.round((r.monthly / count) * 100) / 100, base)}</span>/月</span>}
                      {ot && <span>另有 {ot.count} 个买断，共 <span className="num text-soft">{money(ot.total, base)}</span></span>}
                    </div>
                    {subs.length === 0 ? (
                      <p className="text-[13px] text-faint">没有可显示的订阅</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {subs.map((s) => {
                          const m = s.amount_in_base ?? 0
                          const share = r.monthly > 0 ? Math.round((m / r.monthly) * 100) : 0
                          return (
                            <li key={s.id} className="flex items-center gap-2 text-[13px]">
                              <SubIcon icon={s.icon} name={s.name} size={20} />
                              <span className="min-w-0 flex-1 truncate text-soft">{s.name}</span>
                              <span className="num hidden shrink-0 text-[12px] text-faint sm:inline">{money(s.amount, s.currency)}{cycleSuffix(s.cycle, s.cycle_count)}</span>
                              <span className="num shrink-0 text-fg">{money(m, base)}<span className="text-[12px] text-faint">/月</span></span>
                              <span className="num w-9 shrink-0 text-right text-[12px] text-faint">{share}%</span>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}
