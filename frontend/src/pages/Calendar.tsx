import { CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useCategories, useSubscriptions } from '@/api/hooks'
import type { Subscription } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { RenewDialog } from '@/components/RenewDialog'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PageHeader, Skeleton, Tip } from '@/components/ui/misc'
import { daysInMonth, parseYMD, todayYMD } from '@/lib/billing'
import { cn } from '@/lib/cn'
import { AgendaPanel } from './calendar/AgendaPanel'
import { IcsDialog } from './calendar/IcsDialog'
import { MonthGrid, dotTone, type GridCell } from './calendar/MonthGrid'
import { MonthSummary } from './calendar/MonthSummary'
import {
  TONE_LABEL, addMonths, isBilling, monthEnd, monthStart, occurrencesBetween, sameYM, shiftCycle, ymLabel, ymOf,
  type OccTone, type Occurrence, type YM,
} from './calendar/occurrences'

/** 当月的格子：周一开头，前后用相邻月份补齐整周（5 或 6 行） */
function buildCells(ym: YM): GridCell[] {
  const first = monthStart(ym)
  const { year, month } = parseYMD(first)
  const lead = (new Date(year, month - 1, 1).getDay() + 6) % 7 // 周一 = 0
  const total = Math.ceil((lead + daysInMonth(year, month)) / 7) * 7
  const start = shiftCycle(first, 'day', -lead, null)
  return Array.from({ length: total }, (_, i) => {
    const date = shiftCycle(start, 'day', i, null)
    const p = parseYMD(date)
    return { date, day: p.day, inMonth: p.month === month && p.year === year, col: i % 7 }
  })
}

const LEGEND: OccTone[] = ['late', 'soon', 'ok', 'projected', 'past', 'deadline', 'collect']

export default function CalendarPage() {
  const { user } = useAuth()
  const base = user?.base_currency || 'CNY'
  const subsQ = useSubscriptions()
  const cats = useCategories()
  const today = todayYMD()
  const [ym, setYm] = useState<YM>(() => ymOf(today))
  const [selected, setSelected] = useState<string | null>(null)
  const [renewing, setRenewing] = useState<Subscription | null>(null)
  const [icsOpen, setIcsOpen] = useState(false)
  const agendaRef = useRef<HTMLDivElement>(null)
  const pendingScroll = useRef(false)

  const catMap = useMemo(() => new Map((cats.data || []).map((c) => [c.id, c])), [cats.data])
  const cells = useMemo(() => buildCells(ym), [ym])

  const view = useMemo(() => {
    const subs = subsQ.data || []
    const opt = { calendarOnly: true, deadlines: true, base, today }
    const all = occurrencesBetween(subs, cells[0].date, cells[cells.length - 1].date, opt)
    const byDate = new Map<string, Occurrence[]>()
    for (const o of all) {
      if (!byDate.has(o.date)) byDate.set(o.date, [])
      byDate.get(o.date)!.push(o)
    }
    const from = monthStart(ym)
    const to = monthEnd(ym)
    const inMonth = all.filter((o) => o.date >= from && o.date <= to)
    const prev = addMonths(ym, -1)
    const prevTotal = occurrencesBetween(subs, monthStart(prev), monthEnd(prev), { ...opt, deadlines: false })
      .reduce((n, o) => n + o.amount, 0)
    const hiddenCount = subs.filter((s) => s.is_active && s.billing_type === 'recurring' && s.show_in_calendar === false).length
    return { byDate, inMonth, prevTotal, hiddenCount }
  }, [subsQ.data, cells, ym, base, today])

  const agendaItems = selected ? view.byDate.get(selected) || [] : view.inMonth
  const isCurrent = sameYM(ym, ymOf(today))

  function go(n: number) {
    setYm((v) => addMonths(v, n))
    setSelected(null)
  }
  function goToday() {
    setYm(ymOf(today))
    setSelected(null)
  }
  function select(date: string) {
    if (selected === date) { setSelected(null); return }
    const target = ymOf(date)
    if (!sameYM(target, ym)) setYm(target)
    setSelected(date)
    pendingScroll.current = true
  }

  // 窄屏下日程列表在日历下方：选中日期后，如果列表完全不在视野里，就滚到能看见列表开头的位置
  useEffect(() => {
    if (!pendingScroll.current || !selected) return
    pendingScroll.current = false
    const el = agendaRef.current
    if (!el || window.matchMedia('(min-width: 1280px)').matches) return
    const top = el.getBoundingClientRect().top
    if (top > window.innerHeight - 96) window.scrollBy({ top: top - window.innerHeight * 0.45, behavior: 'smooth' })
  }, [selected])

  const monthBilling = view.inMonth.filter(isBilling)

  return (
    <div>
      <PageHeader
        title="日历"
        desc="每个月哪天要付、要收，点日期看当天明细"
        actions={<Button icon={<CalendarPlus className="size-4" />} onClick={() => setIcsOpen(true)}>订阅到手机日历</Button>}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="min-w-0 overflow-hidden">
          {/* 月份切换 */}
          <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3 md:px-5">
            <div className="min-w-0">
              <h2 className="num text-[18px] font-semibold tracking-tight text-fg">
                {ym.month}月<span className="ml-1.5 text-[15px] font-normal text-muted">{ym.year}</span>
              </h2>
              <p className="mt-0.5 text-[13px] text-muted">
                {subsQ.isLoading ? '正在加载…' : monthBilling.length ? `${monthBilling.length} 笔续费` : '本月没有续费'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Tip content={ymLabel(addMonths(ym, -1))}>
                <Button variant="ghost" size="icon" aria-label="上个月" onClick={() => go(-1)}><ChevronLeft className="size-4" /></Button>
              </Tip>
              <Button variant={isCurrent ? 'ghost' : 'secondary'} size="sm" onClick={goToday} disabled={isCurrent && !selected}>今天</Button>
              <Tip content={ymLabel(addMonths(ym, 1))}>
                <Button variant="ghost" size="icon" aria-label="下个月" onClick={() => go(1)}><ChevronRight className="size-4" /></Button>
              </Tip>
            </div>
          </div>

          <div className="px-1 md:px-2">
            {subsQ.isLoading ? (
              <div className="grid grid-cols-7 gap-1 px-1 pb-2">
                {Array.from({ length: 35 }, (_, i) => <Skeleton key={i} className="h-[54px] md:h-[108px]" />)}
              </div>
            ) : (
              <MonthGrid ym={ym} cells={cells} byDate={view.byDate} today={today} selected={selected} base={base} onSelect={select} />
            )}
          </div>

          {/* 图例 */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line px-4 py-3 text-[13px] text-muted md:px-5">
            {LEGEND.map((t) => (
              <span key={t} className="flex items-center gap-1.5">
                <span className={cn('size-2 rounded-full', dotTone[t])} />
                {TONE_LABEL[t]}
              </span>
            ))}
          </div>
        </Card>

        <div className="flex min-w-0 flex-col gap-6">
          {subsQ.isLoading ? (
            <>
              <Skeleton className="h-56 rounded-[var(--radius-card)]" />
              <Skeleton className="h-72 rounded-[var(--radius-card)]" />
            </>
          ) : (
            <>
              <div className="order-2 xl:order-1">
                <MonthSummary ym={ym} items={view.inMonth} prevTotal={view.prevTotal} today={today} base={base} hiddenCount={view.hiddenCount} />
              </div>
              <div ref={agendaRef} className="order-1 scroll-mt-20 xl:order-2">
                <AgendaPanel
                  ym={ym}
                  selected={selected}
                  items={agendaItems}
                  today={today}
                  base={base}
                  catMap={catMap}
                  onClear={() => setSelected(null)}
                  onRenew={setRenewing}
                />
              </div>
            </>
          )}
        </div>
      </div>

      <RenewDialog key={renewing?.id} sub={renewing} onClose={() => setRenewing(null)} />
      <IcsDialog open={icsOpen} onOpenChange={setIcsOpen} />
    </div>
  )
}
