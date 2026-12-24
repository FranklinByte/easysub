import { useQuery } from '@tanstack/react-query'
import { CalendarClock, CheckCircle2, Package, Receipt, RefreshCw, TrendingUp } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { api } from '@/api/client'
import type { Category, Subscription } from '@/api/types'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge, EmptyState, Skeleton, Tabs, Tip } from '@/components/ui/misc'
import { daysFromToday } from '@/lib/billing'
import { cn } from '@/lib/cn'
import { SOON_DAYS, cycleSuffix, daysText, displayName, money, shortDate, weekdayName } from '@/lib/format'
import type { CategoryDetail, RecentPayments } from './types'

export type CatLookup = (id: number | null | undefined) => Category | undefined

// ---------- 通用行 ----------
function SubRow({ icon, name, plan, meta, remark, right, lead, action, className, children }: {
  icon: string | null
  name: string
  plan?: string | null
  meta?: ReactNode
  remark?: string | null
  right?: ReactNode
  lead?: ReactNode
  action?: ReactNode
  className?: string
  children?: ReactNode
}) {
  return (
    <div className={cn('group rounded-[var(--radius-card)] px-3 py-2.5 transition-colors hover:bg-surface-2', className)}>
      <div className="flex items-center gap-3">
        {lead}
        <SubIcon icon={icon} name={name} size={34} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-medium text-fg">{name}</span>
            {plan && <span className="hidden min-w-0 truncate text-[13px] text-muted sm:inline">· {plan}</span>}
          </div>
          {meta && <div className="mt-0.5 flex min-w-0 items-center gap-1.5 truncate text-[13px] text-muted">{meta}</div>}
          {remark && <div className="mt-0.5 truncate text-[13px] text-faint">{remark}</div>}
        </div>
        {right && <div className="flex shrink-0 flex-col items-end gap-1 text-right">{right}</div>}
        {action}
      </div>
      {children}
    </div>
  )
}

function Amount({ amount, currency, base, inBase, suffix }: { amount: number; currency: string; base: string; inBase?: number | null; suffix?: string }) {
  return (
    <>
      <div className="num text-sm font-medium text-fg">{money(amount, currency)}{suffix && <span className="text-[12px] font-normal text-faint">{suffix}</span>}</div>
      {currency !== base && inBase != null && amount > 0 && <div className="num text-[12px] text-faint">≈ {money(inBase, base)}</div>}
    </>
  )
}

function CatText({ cat }: { cat?: Category }) {
  if (!cat) return <span className="truncate">未分类</span>
  return <span className="truncate">{cat.icon} {displayName(cat.name)}</span>
}

function RenewButton({ sub, danger, onRenew }: { sub: Subscription; danger?: boolean; onRenew: (s: Subscription) => void }) {
  return (
    <Tip content="标记已续费">
      <Button
        variant={danger ? 'danger' : 'ghost'}
        size="icon-sm"
        aria-label={`续费 ${sub.name}`}
        onClick={() => onRenew(sub)}
        className={cn(!danger && 'sm:opacity-60 sm:group-hover:opacity-100 sm:focus-visible:opacity-100')}
      >
        <RefreshCw className="size-3.5" />
      </Button>
    </Tip>
  )
}

/** 列表太长时先显示一部分 */
function useShowMore<T>(items: T[], limit: number) {
  const [all, setAll] = useState(false)
  const shown = all ? items : items.slice(0, limit)
  const footer = items.length > limit ? (
    <div className="px-3 pt-1">
      <Button variant="ghost" size="sm" className="w-full justify-center" onClick={() => setAll((v) => !v)}>
        {all ? '收起' : `显示全部 ${items.length} 项`}
      </Button>
    </div>
  ) : null
  return { shown, footer }
}

function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return <div className="space-y-2 px-5 pb-5">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>
}

// ---------- 支出排行 ----------
export function RankingCard({ ranking, monthlyTotal, base, cat, loading }: {
  ranking?: Subscription[]
  monthlyTotal: number
  base: string
  cat: CatLookup
  loading: boolean
}) {
  const items = ranking || []
  const max = Math.max(...items.map((s) => s.amount_in_base ?? 0), 0.01)
  const { shown, footer } = useShowMore(items, 8)
  return (
    <Card className="min-w-0">
      <CardHeader
        title="支出排行"
        desc={items.length ? `按折算后的月成本，${items.length} 个周期订阅` : '按折算后的月成本'}
      />
      {loading ? <ListSkeleton rows={6} /> : items.length === 0 ? (
        <EmptyState icon={<TrendingUp />} title="还没有周期订阅" />
      ) : (
        <div className="px-2 pb-3">
          {shown.map((s, i) => {
            const m = s.amount_in_base ?? 0
            const pct = monthlyTotal > 0 ? (m / monthlyTotal) * 100 : 0
            return (
              <SubRow
                key={s.id}
                icon={s.icon}
                name={s.name}
                plan={s.plan}
                remark={s.remark}
                lead={<span className={cn('num w-5 shrink-0 text-right text-[14px] font-semibold', i < 3 ? 'text-soft' : 'text-faint')}>{i + 1}</span>}
                meta={<><CatText cat={cat(s.category_id)} /><span className="num shrink-0">· {money(s.amount, s.currency)}{cycleSuffix(s.cycle, s.cycle_count)}</span></>}
                right={
                  <>
                    <div className="num text-sm font-medium text-fg">{money(m, base)}<span className="text-[12px] font-normal text-faint">/月</span></div>
                    <div className="num text-[12px] text-faint">占 {pct < 0.1 && pct > 0 ? '<0.1' : Math.round(pct * 10) / 10}%</div>
                  </>
                }
              >
                <Tip content={`${s.name}：每月 ${money(m, base)}，一年约 ${money(Math.round(m * 12 * 100) / 100, base)}`}>
                  <div className="mt-2 ml-[78px] h-1 rounded-full bg-surface-3">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(m > 0 ? 1 : 0, (m / max) * 100)}%` }} />
                  </div>
                </Tip>
              </SubRow>
            )
          })}
          {footer}
        </div>
      )}
    </Card>
  )
}

// ---------- 即将续费 ----------
const DAY_OPTIONS = [
  { value: '7', label: '7 天' },
  { value: '30', label: '30 天' },
  { value: '90', label: '90 天' },
  { value: '365', label: '1 年' },
]

export function UpcomingCard({ base, cat, onRenew }: { base: string; cat: CatLookup; onRenew: (s: Subscription) => void }) {
  const [days, setDays] = useState('30')
  const q = useQuery({
    queryKey: ['reports', 'upcoming', Number(days)],
    queryFn: () => api.get<Subscription[]>('/api/reports/upcoming', { days }),
    placeholderData: (prev) => prev,
  })
  const items = q.data || []
  const sum = items.reduce((n, s) => n + (s.amount_in_base ?? 0), 0)
  const { shown, footer } = useShowMore(items, 8)
  const label = DAY_OPTIONS.find((o) => o.value === days)?.label
  return (
    <Card className="min-w-0">
      <CardHeader
        title="即将续费"
        desc={q.isLoading ? undefined : items.length ? `${items.length} 项，合计约 ${money(sum, base)}` : `未来 ${label}内没有续费`}
        className="flex-wrap"
        action={<Tabs value={days} onChange={setDays} items={DAY_OPTIONS} className="[&>button]:px-2 sm:[&>button]:px-2.5" />}
      />
      {q.isLoading ? <ListSkeleton /> : items.length === 0 ? (
        <EmptyState className="py-8" icon={<CalendarClock />} title={`未来 ${label}内没有续费`} desc="可以把时间范围调大一些看看" />
      ) : (
        <div className={cn('px-2 pb-3 transition-opacity', q.isPlaceholderData && 'opacity-60')}>
          {shown.map((s) => {
            const d = daysFromToday(s.next_renewal_date) ?? 0
            return (
              <SubRow
                key={s.id}
                icon={s.icon}
                name={s.name}
                plan={s.plan}
                remark={s.remark}
                meta={<><span className="num shrink-0">{shortDate(s.next_renewal_date)} {s.next_renewal_date && weekdayName(s.next_renewal_date)}</span><span className="shrink-0">·</span><CatText cat={cat(s.category_id)} /></>}
                right={
                  <>
                    <Amount amount={s.amount} currency={s.currency} base={base} inBase={s.amount_in_base} />
                    <Badge tone={d <= SOON_DAYS ? 'soon' : 'default'}>{daysText(s.next_renewal_date)}</Badge>
                  </>
                }
                action={<RenewButton sub={s} onRenew={onRenew} />}
              />
            )
          })}
          {footer}
        </div>
      )}
    </Card>
  )
}

// ---------- 已过期 ----------
export function ExpiredCard({ items, base, cat, loading, onRenew }: { items?: Subscription[]; base: string; cat: CatLookup; loading: boolean; onRenew: (s: Subscription) => void }) {
  const list = items || []
  const { shown, footer } = useShowMore(list, 6)
  return (
    <Card className="min-w-0">
      <CardHeader title="已过期" desc={list.length ? `${list.length} 项过了续费日还没标记续费` : undefined} />
      {loading ? <ListSkeleton rows={2} /> : list.length === 0 ? (
        <div className="flex items-center gap-3 px-5 pb-5 text-[14px] text-muted">
          <span className="grid size-9 place-items-center rounded-[var(--radius-card)] bg-ok-soft text-ok"><CheckCircle2 className="size-[18px]" /></span>
          全部按时续费，没有过期的订阅
        </div>
      ) : (
        <div className="px-2 pb-3">
          {shown.map((s) => (
            <SubRow
              key={s.id}
              icon={s.icon}
              name={s.name}
              plan={s.plan}
              remark={s.remark}
              meta={<><span className="num shrink-0">应于 {shortDate(s.next_renewal_date)}</span><span className="shrink-0">·</span><CatText cat={cat(s.category_id)} /></>}
              right={
                <>
                  <Amount amount={s.amount} currency={s.currency} base={base} inBase={s.amount_in_base} />
                  {s.is_active ? <Badge tone="late" dot>{daysText(s.next_renewal_date)}</Badge> : <Badge tone="muted">已停用</Badge>}
                </>
              }
              action={<RenewButton sub={s} danger={s.is_active} onRenew={onRenew} />}
            />
          ))}
          {footer}
        </div>
      )}
    </Card>
  )
}

// ---------- 近期付款 ----------
export function RecentPaymentsCard({ data, loading }: { data?: RecentPayments; loading: boolean }) {
  const base = data?.base_currency || 'CNY'
  const list = data?.items || []
  const { shown, footer } = useShowMore(list, 8)
  const sum = list.reduce((n, p) => n + p.amount_in_base, 0)
  return (
    <Card className="min-w-0">
      <CardHeader title="近期付款" desc={list.length ? `最近 ${list.length} 笔，合计约 ${money(sum, base)}` : '按最近一次续费 / 购买日期'} />
      {loading ? <ListSkeleton /> : list.length === 0 ? (
        <EmptyState className="py-8" icon={<Receipt />} title="还没有付款记录" desc="在订阅上点「标记已付」后，最近一次付款会出现在这里" />
      ) : (
        <div className="px-2 pb-3">
          {shown.map((p) => {
            const date = p.date.slice(0, 10)
            return (
              <SubRow
                key={`${p.id}-${p.date}`}
                icon={p.icon}
                name={p.name}
                plan={p.plan}
                remark={p.remark}
                meta={
                  <>
                    <span className="num shrink-0">{shortDate(date)}</span>
                    <span className="shrink-0">·</span>
                    <span className="truncate">{p.category ? displayName(p.category) : '未分类'}</span>
                  </>
                }
                right={
                  <>
                    <Amount amount={p.amount} currency={p.currency} base={base} inBase={p.amount_in_base} />
                    <Badge tone={p.billing_type === 'one_time' ? 'info' : 'muted'}>{p.billing_type === 'one_time' ? '买断' : '续费'}</Badge>
                  </>
                }
              />
            )
          })}
          {footer}
        </div>
      )}
    </Card>
  )
}

// ---------- 永久购买 ----------
export function OneTimeCard({ items, byCategory, base, cat, loading }: {
  items?: Subscription[]
  /** /category-detail 的 one_time：启用中的买断按分类汇总 */
  byCategory?: CategoryDetail['one_time']
  base: string
  cat: CatLookup
  loading: boolean
}) {
  const list = [...(items || [])].sort((a, b) => b.start_date.localeCompare(a.start_date))
  const total = Math.round(list.reduce((n, s) => n + (s.amount_in_base ?? 0), 0) * 100) / 100
  const { shown, footer } = useShowMore(list, 6)
  return (
    <Card className="min-w-0">
      <CardHeader title="永久购买" desc={list.length ? `${list.length} 项买断，共 ${money(total, base)}，不计入月支出` : '一次性买断的软件、会员等'} />
      {loading ? <ListSkeleton rows={2} /> : list.length === 0 ? (
        <EmptyState className="py-8" icon={<Package />} title="没有永久购买" desc="添加订阅时把计费方式选为「一次性买断」就会出现在这里" />
      ) : (
        <div className="px-2 pb-3">
          {byCategory && byCategory.length > 0 && (
            <div className="mx-3 mb-2 flex flex-wrap gap-1.5" aria-label="按分类汇总">
              {byCategory.map((c) => (
                <span key={c.category} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-2 py-1 text-[13px]">
                  <span className="text-soft">{displayName(c.category)}</span>
                  <span className="num text-fg">{money(c.total, base)}</span>
                  <span className="num text-faint">{c.count} 项</span>
                </span>
              ))}
            </div>
          )}
          {shown.map((s) => (
            <SubRow
              key={s.id}
              icon={s.icon}
              name={s.name}
              plan={s.plan}
              remark={s.remark}
              meta={<><span className="num shrink-0">购于 {shortDate(s.start_date)}</span><span className="shrink-0">·</span><CatText cat={cat(s.category_id)} /></>}
              right={
                <>
                  <Amount amount={s.amount} currency={s.currency} base={base} inBase={s.amount_in_base} />
                  {!s.is_active && <Badge tone="muted">已停用</Badge>}
                </>
              }
            />
          ))}
          {footer}
        </div>
      )}
    </Card>
  )
}
