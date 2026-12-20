import { CalendarDays, CalendarX2, Hourglass, RefreshCw, X } from 'lucide-react'
import type { Category, Subscription } from '@/api/types'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge, EmptyState, Tip } from '@/components/ui/misc'
import { daysFromToday } from '@/lib/billing'
import { cn } from '@/lib/cn'
import { SOON_DAYS, cycleLabel, daysText, displayName, money, shortDate, weekdayName } from '@/lib/format'
import { dotTone } from './MonthGrid'
import { TONE_LABEL, isBilling, occTone, type Occurrence, type YM } from './occurrences'

/** 相对今天的说法：今天 / 明天 / 昨天 / 3 天后 / 5 天前 */
export function relDay(date: string) {
  const d = daysFromToday(date) ?? 0
  if (d === 0) return '今天'
  if (d === 1) return '明天'
  if (d === -1) return '昨天'
  return d > 0 ? `${d} 天后` : `${-d} 天前`
}

function groupByDate(items: Occurrence[]): [string, Occurrence[]][] {
  const m = new Map<string, Occurrence[]>()
  for (const o of items) {
    if (!m.has(o.date)) m.set(o.date, [])
    m.get(o.date)!.push(o)
  }
  return [...m.entries()]
}

function OccBadge({ o, today }: { o: Occurrence; today: string }) {
  const tone = occTone(o, today)
  if (o.kind === 'past') return <Tip content="按周期从下次续费日往前推算，实际扣费以账单为准"><span><Badge tone="muted">往期</Badge></span></Tip>
  if (o.kind === 'projected') return <Tip content="按周期推算的后续续费日，续费后会自动顺延"><span><Badge tone="muted">预估</Badge></span></Tip>
  if (o.kind === 'trial' || o.kind === 'cancel') return <Badge tone="info" dot>{o.kind === 'trial' ? '试用结束' : '取消截止'}</Badge>
  return <Badge tone={tone === 'late' ? 'late' : tone === 'soon' ? 'soon' : 'ok'} dot>{daysText(o.date)}</Badge>
}

function OccRow({ o, today, cat, base, onRenew }: { o: Occurrence; today: string; cat?: Category; base: string; onRenew: (s: Subscription) => void }) {
  const s = o.sub
  const deadline = o.kind === 'trial' || o.kind === 'cancel'
  const late = o.kind === 'due' && occTone(o, today) === 'late'
  return (
    <div className={cn('group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-2', o.kind === 'past' && 'opacity-70')}>
      <div className="relative shrink-0">
        <SubIcon icon={s.icon} name={s.name} size={34} />
        {deadline && (
          <span className="absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full border-2 border-surface bg-info text-bg [&>svg]:size-2.5">
            {o.kind === 'trial' ? <Hourglass /> : <CalendarX2 />}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-sm font-medium text-fg">{s.name}</span>
          {s.plan && <span className="hidden truncate text-[12px] text-muted sm:inline">· {s.plan}</span>}
        </div>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] text-muted">
          <span className={deadline ? 'truncate' : 'shrink-0'}>{deadline ? (o.kind === 'trial' ? '试用到期，记得决定是否继续' : '在这天前取消可避免扣费') : cycleLabel(s.cycle, s.cycle_count)}</span>
          {!deadline && cat && <span className="truncate">· {cat.icon} {displayName(cat.name)}</span>}
          {!deadline && !s.auto_renew && <span className="hidden shrink-0 sm:inline">· 手动续费</span>}
        </div>
        {s.remark && <div className="mt-0.5 truncate text-[12px] text-faint">{s.remark}</div>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {!deadline && (
          <div className="num text-right text-sm font-medium text-fg">
            {money(s.amount, s.currency)}
            {s.currency !== base && o.amount > 0 && <span className="ml-1 hidden text-[11px] font-normal text-faint sm:inline xl:hidden">≈{money(o.amount, base)}</span>}
          </div>
        )}
        <OccBadge o={o} today={today} />
      </div>
      {o.kind === 'due' ? (
        <Tip content="标记已续费">
          <Button
            variant={late ? 'danger' : 'ghost'}
            size="icon-sm"
            aria-label={`续费 ${s.name}`}
            onClick={() => onRenew(s)}
            className={cn(!late && 'sm:opacity-60 sm:group-hover:opacity-100 sm:focus-visible:opacity-100')}
          >
            <RefreshCw className="size-3.5" />
          </Button>
        </Tip>
      ) : <span className="w-7 shrink-0" aria-hidden />}
    </div>
  )
}

function Group({ date, today, children }: { date: string; today: string; children: React.ReactNode }) {
  const d = daysFromToday(date) ?? 0
  const isToday = date === today
  return (
    <div className="mt-2 first:mt-0">
      <div className="flex items-center gap-2 px-3 py-1.5 text-[12px]">
        <span className={cn('size-1.5 rounded-full', isToday ? 'bg-accent' : d < 0 ? 'bg-faint' : d <= SOON_DAYS ? 'bg-soon' : 'bg-line-strong')} />
        <span className={cn('num font-medium', d < 0 ? 'text-muted' : 'text-soft')}>{shortDate(date)} {weekdayName(date)}</span>
        <span className={cn(isToday ? 'text-accent-strong' : d >= 0 && d <= SOON_DAYS ? 'text-soon' : 'text-faint')}>· {relDay(date)}</span>
      </div>
      <div>{children}</div>
    </div>
  )
}

/** 选中某天时列出当天事项；没选中时列出整月日程 */
export function AgendaPanel({ ym, selected, items, today, base, catMap, onClear, onRenew }: {
  ym: YM
  selected: string | null
  items: Occurrence[]
  today: string
  base: string
  catMap: Map<number, Category>
  onClear: () => void
  onRenew: (s: Subscription) => void
}) {
  const billing = items.filter(isBilling)
  const sum = billing.reduce((n, o) => n + o.amount, 0)
  const deadlines = items.length - billing.length
  const title = selected ? `${shortDate(selected)} ${weekdayName(selected)}` : `${ym.month}月日程`
  const parts = [
    billing.length ? `${billing.length} 笔续费，合计 ${money(sum, base)}` : '',
    deadlines ? `${deadlines} 个截止日` : '',
  ].filter(Boolean)
  const desc = parts.length ? parts.join(' · ') : undefined
  const row = (o: Occurrence) => (
    <OccRow key={o.id} o={o} today={today} cat={o.sub.category_id != null ? catMap.get(o.sub.category_id) : undefined} base={base} onRenew={onRenew} />
  )

  return (
    <Card>
      <CardHeader
        title={<span className="flex items-center gap-2">{title}{selected && <Badge tone={selected === today ? 'accent' : 'muted'}>{relDay(selected)}</Badge>}</span>}
        desc={desc}
        action={selected ? <Button variant="ghost" size="sm" icon={<X className="size-3.5" />} onClick={onClear}>整月</Button> : undefined}
      />
      <div className="px-2 pb-3">
        {items.length === 0 ? (
          <EmptyState
            className="py-10"
            icon={<CalendarDays />}
            title={selected ? '这天没有续费' : '这个月没有续费'}
            desc={selected ? '点日历上带标记的日期查看当天的续费' : '可以翻到其它月份看看'}
          />
        ) : selected ? (
          items.map(row)
        ) : (
          groupByDate(items).map(([date, list]) => (
            <Group key={date} date={date} today={today}>{list.map(row)}</Group>
          ))
        )}
      </div>
      {items.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-5 py-3 text-[12px] text-muted">
          {(['late', 'soon', 'ok', 'projected', 'past', 'deadline'] as const)
            .map((t) => [t, items.filter((o) => occTone(o, today) === t).length] as const)
            .filter(([, n]) => n > 0)
            .map(([t, n]) => (
              <span key={t} className="flex items-center gap-1.5">
                <span className={cn('size-[7px] rounded-full', dotTone[t])} />
                {TONE_LABEL[t]}
                <span className="num text-faint">{n}</span>
              </span>
            ))}
        </div>
      )}
    </Card>
  )
}
