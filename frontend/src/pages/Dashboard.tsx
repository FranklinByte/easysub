import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, Clock3, HandCoins, Layers, Plus, RefreshCw, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { api } from '@/api/client'
import { useCategories, useDashboard, useMembers, useSubscriptions } from '@/api/hooks'
import type { Category, Insights, Subscription } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { RenewDialog } from '@/components/RenewDialog'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, StatCard } from '@/components/ui/Card'
import { Badge, EmptyState, Skeleton, Tip } from '@/components/ui/misc'
import { addCycle, daysFromToday, todayYMD } from '@/lib/billing'
import { cn } from '@/lib/cn'
import { SOON_DAYS, cycleSuffix, daysText, displayName, money, shortDate, subStatus, weekdayName } from '@/lib/format'
import { memberBase, memberStatus, pendingMembers, round2, type PendingItem } from '@/pages/carpool/model'
import { MemberAvatar } from '@/pages/carpool/parts'
import { PayDialog, type PayTarget } from '@/pages/carpool/PayDialog'

const HORIZON = 30

function greeting() {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 11) return '早上好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}

export default function DashboardPage() {
  const { user } = useAuth()
  const dash = useDashboard()
  const subsQ = useSubscriptions()
  const cats = useCategories()
  const insights = useQuery({ queryKey: ['reports', 'insights'], queryFn: () => api.get<Insights>('/api/reports/insights') })
  const membersQ = useMembers()
  const [renewing, setRenewing] = useState<Subscription | null>(null)
  const [paying, setPaying] = useState<PayTarget | null>(null)

  const base = dash.data?.base_currency || user?.base_currency || 'CNY'
  const catMap = useMemo(() => new Map((cats.data || []).map((c) => [c.id, c])), [cats.data])

  const view = useMemo(() => {
    const all = subsQ.data || []
    const recurring = all.filter((s) => s.billing_type === 'recurring' && s.is_active && s.next_renewal_date)
    const late = recurring.filter((s) => subStatus(s) === 'late').sort((a, b) => a.next_renewal_date!.localeCompare(b.next_renewal_date!))
    const upcoming = recurring
      .filter((s) => { const d = daysFromToday(s.next_renewal_date); return d !== null && d >= 0 && d < HORIZON })
      .sort((a, b) => a.next_renewal_date!.localeCompare(b.next_renewal_date!))
    const soon = upcoming.filter((s) => (daysFromToday(s.next_renewal_date) ?? 99) <= SOON_DAYS)
    const deadlines = all
      .flatMap((s) => [
        s.trial_end ? { sub: s, kind: '试用结束', date: s.trial_end } : null,
        s.cancel_by ? { sub: s, kind: '取消截止', date: s.cancel_by } : null,
      ])
      .filter((x): x is { sub: Subscription; kind: string; date: string } => !!x)
      .filter((x) => { const d = daysFromToday(x.date); return d !== null && d >= 0 && d <= HORIZON })
      .sort((a, b) => a.date.localeCompare(b.date))
    return {
      all, late, upcoming, soon, deadlines,
      paused: all.filter((s) => !s.is_active).length,
      soonSum: soon.reduce((n, s) => n + (s.amount_in_base ?? 0), 0),
    }
  }, [subsQ.data])

  // 车队：逾期和 7 天内要收车费的车友
  const collect = useMemo(() => {
    const items = pendingMembers(membersQ.data || [], subsQ.data || [])
    return { items, late: items.filter((it) => memberStatus(it.member) === 'late').length, hasMembers: !!membersQ.data?.length }
  }, [membersQ.data, subsQ.data])

  const loading = dash.isLoading || subsQ.isLoading

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-fg">{greeting()}，{user?.username}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
            {loading ? '正在加载…' : view.late.length || view.soon.length || collect.items.length ? (
              <>
                {view.late.length > 0 && <span className="text-late">{view.late.length} 个已过期待处理</span>}
                {view.soon.length > 0 && <span className="text-soon">{view.soon.length} 个 {SOON_DAYS} 天内续费</span>}
                {collect.items.length > 0 && (
                  <Link to="/carpool" className={cn('hover:underline', collect.late ? 'text-late' : 'text-soon')}>{collect.items.length} 位车友待收</Link>
                )}
              </>
            ) : <span className="text-ok">近期没有要续费的项目，一切正常</span>}
          </p>
        </div>
        <Link to="/subscriptions?new=1"><Button variant="primary" icon={<Plus className="size-4" />}>添加订阅</Button></Link>
      </div>

      {/* 统计卡片 */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {loading ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[118px] rounded-2xl" />) : (
          <>
            <StatCard label="月均支出" value={money(dash.data?.month_spend, base)} hint={`按当前汇率折算 · 一年约 ${money(dash.data?.year_spend, base, { compact: true })}`} icon={<Wallet />} />
            <StatCard label="活跃订阅" value={dash.data?.active_count ?? 0} hint={`共 ${view.all.length} 个${view.paused ? `，${view.paused} 个已停用` : ''}`} icon={<Layers />} tone="info" />
            <StatCard label={`${SOON_DAYS} 天内续费`} value={view.soon.length} hint={view.soon.length ? `合计约 ${money(view.soonSum, base)}` : '这周很清闲'} icon={<Clock3 />} tone="soon" />
            {view.late.length ? (
              <StatCard label="已过期" value={view.late.length} hint="续费后记得点「续费」更新日期" icon={<AlertTriangle />} tone="late" />
            ) : (
              <StatCard label="已过期" value={0} hint="全部按时续费" icon={<CheckCircle2 />} tone="ok" />
            )}
          </>
        )}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        {/* 左：未来 30 天 */}
        <Card className="xl:col-span-2">
          <CardHeader
            title={`接下来 ${HORIZON} 天`}
            desc={loading ? undefined : `${view.upcoming.length} 项续费${view.late.length ? `，另有 ${view.late.length} 项已过期` : ''}`}
            action={<Link to="/calendar" className="flex items-center gap-1 text-[13px] text-muted hover:text-fg">日历<ArrowRight className="size-3.5" /></Link>}
          />
          {loading ? <div className="space-y-3 px-5 pb-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div> : (
            <>
              <HorizonStrip subs={view.upcoming} />
              <div className="px-2 pb-3">
                {view.late.length > 0 && (
                  <Group title="已过期" tone="late">
                    {view.late.map((s) => <Row key={s.id} sub={s} cat={catMap.get(s.category_id ?? -1)} base={base} onRenew={setRenewing} />)}
                  </Group>
                )}
                {groupByDate(view.upcoming).map(([date, items]) => (
                  <Group key={date} title={`${shortDate(date)} ${weekdayName(date)}`} sub={daysText(date)} tone={(daysFromToday(date) ?? 99) <= SOON_DAYS ? 'soon' : 'default'}>
                    {items.map((s) => <Row key={s.id} sub={s} cat={catMap.get(s.category_id ?? -1)} base={base} onRenew={setRenewing} />)}
                  </Group>
                ))}
                {!view.late.length && !view.upcoming.length && (
                  <EmptyState icon={<CalendarClock />} title={`未来 ${HORIZON} 天没有续费`} desc="可以去订阅页看看更远的安排" action={<Link to="/subscriptions"><Button size="sm">查看全部订阅</Button></Link>} />
                )}
              </div>
            </>
          )}
        </Card>

        {/* 右侧栏 */}
        <div className="flex flex-col gap-6">
          {collect.hasMembers && <CollectCard items={collect.items} base={base} onPay={(it) => setPaying({ member: it.member, sub: it.sub })} />}
          <BudgetCard spent={dash.data?.month_spend ?? 0} budget={dash.data?.monthly_budget ?? null} base={base} loading={loading} />
          <CategoryCard data={insights.data} loading={insights.isLoading} />
          {view.deadlines.length > 0 && (
            <Card>
              <CardHeader title="截止提醒" desc="试用结束、可取消日期，别被自动扣费" />
              <div className="space-y-1 px-3 pb-3">
                {view.deadlines.map((d) => (
                  <div key={`${d.sub.id}-${d.kind}`} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
                    <SubIcon icon={d.sub.icon} name={d.sub.name} size={30} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] text-fg">{d.sub.name}</div>
                      <div className="text-[12px] text-muted">{d.kind} · {shortDate(d.date)}</div>
                    </div>
                    <Badge tone={(daysFromToday(d.date) ?? 99) <= SOON_DAYS ? 'soon' : 'default'}>{daysText(d.date)}</Badge>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>

      <RenewDialog key={renewing?.id} sub={renewing} onClose={() => setRenewing(null)} />
      <PayDialog key={paying?.member.id ?? 'none'} target={paying} onClose={() => setPaying(null)} />
    </div>
  )
}

function groupByDate(subs: Subscription[]): [string, Subscription[]][] {
  const m = new Map<string, Subscription[]>()
  for (const s of subs) {
    const k = s.next_renewal_date!
    if (!m.has(k)) m.set(k, [])
    m.get(k)!.push(s)
  }
  return [...m.entries()]
}

function Group({ title, sub, tone, children }: { title: string; sub?: string; tone: 'late' | 'soon' | 'default'; children: React.ReactNode }) {
  return (
    <div className="mt-2">
      <div className="flex items-center gap-2 px-3 py-1.5 text-[12px]">
        <span className={cn('size-1.5 rounded-full', tone === 'late' ? 'bg-late' : tone === 'soon' ? 'bg-soon' : 'bg-line-strong')} />
        <span className={cn('font-medium', tone === 'late' ? 'text-late' : 'text-soft')}>{title}</span>
        {sub && <span className={tone === 'soon' ? 'text-soon' : 'text-faint'}>· {sub}</span>}
      </div>
      <div>{children}</div>
    </div>
  )
}

function Row({ sub, cat, base, onRenew }: { sub: Subscription; cat?: Category; base: string; onRenew: (s: Subscription) => void }) {
  const st = subStatus(sub)
  return (
    <div className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-2">
      <SubIcon icon={sub.icon} name={sub.name} size={36} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-fg">{sub.name}</span>
          {!sub.auto_renew && <Badge tone="muted" className="hidden sm:inline-flex">手动续费</Badge>}
        </div>
        <div className="mt-0.5 flex items-center gap-2 truncate text-[12px] text-muted">
          {cat && <span>{cat.icon} {displayName(cat.name)}</span>}
          {sub.plan && <span className="truncate">· {sub.plan}</span>}
          {st === 'late' && <span className="text-late">· {daysText(sub.next_renewal_date)}</span>}
        </div>
      </div>
      <div className="text-right">
        <div className="num text-sm font-medium text-fg">{money(sub.amount, sub.currency)}<span className="text-[11px] font-normal text-faint">{cycleSuffix(sub.cycle, sub.cycle_count)}</span></div>
        {sub.currency !== base && sub.amount_in_base != null && sub.amount > 0 && <div className="num text-[11px] text-faint">≈ {money(sub.amount_in_base, base)}</div>}
      </div>
      <Tip content="标记已续费">
        <Button variant={st === 'late' ? 'danger' : 'ghost'} size="icon-sm" aria-label={`续费 ${sub.name}`} onClick={() => onRenew(sub)}
          className={cn(st !== 'late' && 'opacity-60 group-hover:opacity-100')}>
          <RefreshCw className="size-3.5" />
        </Button>
      </Tip>
    </div>
  )
}

/** 未来 30 天的续费分布：每天一根小柱，柱高按当天项目数 */
function HorizonStrip({ subs }: { subs: Subscription[] }) {
  const today = todayYMD()
  const days = Array.from({ length: HORIZON }, (_, i) => (i === 0 ? today : addCycle(today, 'day', i)))
  const byDay = new Map<string, Subscription[]>()
  for (const s of subs) {
    const k = s.next_renewal_date!
    if (!byDay.has(k)) byDay.set(k, [])
    byDay.get(k)!.push(s)
  }
  const max = Math.max(1, ...[...byDay.values()].map((v) => v.length))
  return (
    <div className="px-5 pb-2">
      <div className="flex h-16 items-end gap-[3px] rounded-xl border border-line bg-surface-2/60 px-2.5 pt-2 pb-2" role="img" aria-label={`未来 ${HORIZON} 天每天的续费数量`}>
        {days.map((d, i) => {
          const items = byDay.get(d) || []
          const soon = i <= SOON_DAYS
          const h = items.length ? 22 + (items.length / max) * 70 : 8
          return (
            <Tip key={d} content={items.length ? (
              <div>
                <div className="mb-1 text-muted">{shortDate(d)} {weekdayName(d)} · {daysText(d)}</div>
                {items.map((s) => <div key={s.id}>{s.name}</div>)}
              </div>
            ) : `${shortDate(d)} · 无续费`}>
              <div className="flex h-full flex-1 cursor-default items-end">
                <div
                  className={cn('w-full rounded-[3px] transition-opacity hover:opacity-80', items.length ? (soon ? 'bg-soon' : 'bg-accent') : 'bg-line')}
                  style={{ height: `${h}%` }}
                />
              </div>
            </Tip>
          )
        })}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-faint">
        <span>今天</span><span>{SOON_DAYS} 天</span><span>{HORIZON} 天</span>
      </div>
    </div>
  )
}

/** 待收车费：逾期和 7 天内到期的车友，每人一个「已收款」 */
function CollectCard({ items, base, onPay }: { items: PendingItem[]; base: string; onPay: (it: PendingItem) => void }) {
  const sum = round2(items.reduce((n, it) => n + memberBase(it.member, base), 0))
  return (
    <Card>
      <CardHeader
        title="待收车费"
        desc={items.length ? `${items.length} 位车友，合计约 ${money(sum, base)}` : `近 ${SOON_DAYS} 天没有要收的车费`}
        action={<Link to="/carpool" className="flex items-center gap-1 text-[13px] text-muted hover:text-fg">车队<ArrowRight className="size-3.5" /></Link>}
      />
      {items.length > 0 && (
        <div className="space-y-1 px-3 pb-3">
          {items.map((it) => {
            const m = it.member
            const late = memberStatus(m) === 'late'
            return (
              <div key={m.id} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
                <div className="relative shrink-0">
                  <MemberAvatar name={m.name} size={32} />
                  <SubIcon icon={it.sub.icon} name={it.sub.name} size={16} className="absolute -right-1 -bottom-1 border-2 border-surface" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-baseline gap-1.5">
                    <span className="truncate text-[13px] font-medium text-fg">{m.name}</span>
                    <span className="num shrink-0 text-[12px] text-soft">{money(m.amount, m.currency)}<span className="text-[11px] text-faint">{cycleSuffix(m.cycle, m.cycle_count)}</span></span>
                  </div>
                  <div className="truncate text-[12px]">
                    <span className={late ? 'text-late' : 'text-soon'}>{daysText(m.next_due_date)}</span>
                    <span className="text-muted"> · {it.sub.name}</span>
                  </div>
                </div>
                <Button size="sm" variant={late ? 'primary' : 'secondary'} icon={<HandCoins className="size-3.5" />} onClick={() => onPay(it)} aria-label={`${m.name} 已收款`}>
                  已收款
                </Button>
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}

function BudgetCard({ spent, budget, base, loading }: { spent: number; budget: number | null; base: string; loading: boolean }) {
  if (loading) return <Skeleton className="h-36 rounded-2xl" />
  if (!budget) {
    return (
      <Card className="p-5">
        <div className="text-[15px] font-semibold text-fg">月度预算</div>
        <p className="mt-1 text-[13px] text-muted">设置一个每月订阅预算，超支时这里会提醒你。</p>
        <Link to="/settings?tab=preferences"><Button size="sm" className="mt-3">去设置</Button></Link>
      </Card>
    )
  }
  const pct = Math.min(100, (spent / budget) * 100)
  const over = spent > budget
  return (
    <Card className="p-5">
      <div className="flex items-baseline justify-between">
        <div className="text-[15px] font-semibold text-fg">月度预算</div>
        <div className={cn('num text-[13px]', over ? 'text-late' : 'text-muted')}>{Math.round((spent / budget) * 100)}%</div>
      </div>
      <div className="num mt-3 text-[22px] font-semibold text-fg">
        {money(spent, base)} <span className="text-[13px] font-normal text-faint">/ {money(budget, base)}</span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-3" role="meter" aria-valuemin={0} aria-valuemax={budget} aria-valuenow={spent} aria-label="本月预算使用">
        <div className={cn('h-full rounded-full', over ? 'bg-late' : pct > 85 ? 'bg-soon' : 'bg-accent')} style={{ width: `${pct}%` }} />
      </div>
      <p className={cn('mt-2 text-[12px]', over ? 'text-late' : 'text-muted')}>
        {over ? `已超出 ${money(spent - budget, base)}` : `还剩 ${money(budget - spent, base)}`}
      </p>
    </Card>
  )
}

/** 按分类的月支出：排序横条（一个颜色），不用饼图 */
function CategoryCard({ data, loading }: { data?: Insights; loading: boolean }) {
  const rows = useMemo(() => {
    const b = data?.breakdown || []
    if (b.length <= 6) return b
    const head = b.slice(0, 5)
    const rest = b.slice(5)
    return [...head, { category: `其它 ${rest.length} 类`, monthly: rest.reduce((n, r) => n + r.monthly, 0), percent: Math.round(rest.reduce((n, r) => n + r.percent, 0) * 10) / 10 }]
  }, [data])
  if (loading) return <Skeleton className="h-64 rounded-2xl" />
  const max = Math.max(...rows.map((r) => r.monthly), 1)
  return (
    <Card>
      <CardHeader title="支出分布" desc={data ? `按分类，每月约 ${money(data.monthly_total, data.base_currency)}` : undefined}
        action={<Link to="/reports" className="flex items-center gap-1 text-[13px] text-muted hover:text-fg">报表<ArrowRight className="size-3.5" /></Link>} />
      <div className="space-y-3 px-5 pb-5">
        {rows.length === 0 && <p className="text-[13px] text-muted">还没有周期订阅。</p>}
        {rows.map((r) => (
          <Tip key={r.category} content={`${displayName(r.category)}：每月 ${money(r.monthly, data!.base_currency)}，占 ${r.percent}%`}>
            <div className="cursor-default">
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="truncate text-soft">{displayName(r.category)}</span>
                <span className="num shrink-0 text-fg">{money(r.monthly, data!.base_currency)}<span className="ml-1.5 text-[11px] text-faint">{r.percent}%</span></span>
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-surface-3">
                <div className="h-full rounded-full bg-accent" style={{ width: `${(r.monthly / max) * 100}%` }} />
              </div>
            </div>
          </Tip>
        ))}
      </div>
    </Card>
  )
}
