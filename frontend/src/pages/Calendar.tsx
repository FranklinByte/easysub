import { CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useCategories, useMembers, useSubscriptions } from '@/api/hooks'
import type { Subscription } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { RenewDialog } from '@/components/RenewDialog'
import { Button } from '@/components/ui/Button'
import { PageHeader, Skeleton, Tip } from '@/components/ui/misc'
import { daysInMonth, parseYMD } from '@/lib/billing'
import { cn } from '@/lib/cn'
import { useToday } from '@/lib/useToday'
import { PayDialog, type PayTarget } from '@/pages/carpool/PayDialog'
import { KeepDialog } from '@/pages/sims/KeepDialog'
import { AgendaPanel } from './calendar/AgendaPanel'
import { IcsDialog } from './calendar/IcsDialog'
import { MonthGrid, dotTone, type GridCell } from './calendar/MonthGrid'
import { MonthSummary } from './calendar/MonthSummary'
import {
  TONE_LABEL, addMonths, isBilling, memberOccurrencesBetween, mergeOccurrences, monthEnd, monthStart, occurrencesBetween, sameYM, shiftCycle, ymLabel, ymOf,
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

const LEGEND: OccTone[] = ['late', 'soon', 'ok', 'keep', 'projected', 'past', 'deadline', 'collect']

export default function CalendarPage() {
  const { user } = useAuth()
  const base = user?.base_currency || 'CNY'
  const subsQ = useSubscriptions()
  const membersQ = useMembers()
  const cats = useCategories()
  const today = useToday()
  const [ym, setYm] = useState<YM>(() => ymOf(today))
  const [selected, setSelected] = useState<string | null>(null)
  const [renewing, setRenewing] = useState<Subscription | null>(null)
  const [keeping, setKeeping] = useState<Subscription | null>(null)
  const [paying, setPaying] = useState<PayTarget | null>(null)
  const [icsOpen, setIcsOpen] = useState(false)
  const agendaRef = useRef<HTMLDivElement>(null)
  const pendingScroll = useRef(false)

  const catMap = useMemo(() => new Map((cats.data || []).map((c) => [c.id, c])), [cats.data])
  const cells = useMemo(() => buildCells(ym), [ym])

  // 统一在这里汇总订阅续费、手机卡保号和车友收款，月历格子、月度统计、日程列表共用同一份数据
  const view = useMemo(() => {
    const subs = subsQ.data || []
    const members = membersQ.data || []
    const opt = { calendarOnly: true, deadlines: true, base, today }
    const gridFrom = cells[0].date
    const gridTo = cells[cells.length - 1].date
    const subOcc = occurrencesBetween(subs, gridFrom, gridTo, opt)
    const memOcc = memberOccurrencesBetween(members, subs, gridFrom, gridTo, base)
    const all = mergeOccurrences(subOcc, memOcc)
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
  }, [subsQ.data, membersQ.data, cells, ym, base, today])

  const agendaItems = selected ? view.byDate.get(selected) || [] : view.inMonth
  const isCurrent = sameYM(ym, ymOf(today))
  const loading = subsQ.isLoading || membersQ.isLoading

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
  const monthCollect = view.inMonth.filter((o) => o.kind === 'collect')

  return (
    <div>
      <PageHeader
        title="日历"
        desc="每个月哪天要付、要收、要保号，点日期看当天明细"
        actions={<Button icon={<CalendarPlus className="size-4" />} onClick={() => setIcsOpen(true)}>订阅到手机日历</Button>}
      />

      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="min-w-0 border-t-[3px] border-fg pt-4">
          {/* 月份切换 */}
          <div className="flex items-center justify-between gap-3 pb-3">
            <div className="min-w-0">
              <h2 className="num text-[22px] font-bold tracking-tight text-fg">
                {ym.month}月<span className="ml-1.5 text-[16px] font-normal text-muted">{ym.year}</span>
              </h2>
              <p className="mt-0.5 text-[13px] text-muted">
                {loading ? '正在加载…' : (
                  monthBilling.length || monthCollect.length
                    ? [monthBilling.length ? `${monthBilling.length} 笔付/保号` : '', monthCollect.length ? `${monthCollect.length} 笔待收` : ''].filter(Boolean).join(' · ')
                    : '本月没有安排'
                )}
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

          <div className="overflow-hidden border-y border-line">
            {loading ? (
              <div className="grid grid-cols-7 gap-1 py-2">
                {Array.from({ length: 35 }, (_, i) => <Skeleton key={i} className="h-[54px] md:h-[108px]" />)}
              </div>
            ) : (
              <MonthGrid ym={ym} cells={cells} byDate={view.byDate} today={today} selected={selected} base={base} onSelect={select} />
            )}
          </div>

          {/* 图例 */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-3 text-[13px] text-muted">
            {LEGEND.map((t) => (
              <span key={t} className="flex items-center gap-1.5">
                <span className={cn('size-2 rounded-full', dotTone[t])} />
                {TONE_LABEL[t]}
              </span>
            ))}
          </div>
        </section>

        <div className="flex min-w-0 flex-col gap-10">
          {loading ? (
            <>
              <Skeleton className="h-56" />
              <Skeleton className="h-72" />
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
                  onKeep={setKeeping}
                  onPay={(member, sub) => setPaying({ member, sub })}
                />
              </div>
            </>
          )}
        </div>
      </div>

      <RenewDialog key={renewing?.id} sub={renewing} onClose={() => setRenewing(null)} />
      <KeepDialog key={`k${keeping?.id ?? 'none'}`} sim={keeping} onClose={() => setKeeping(null)} />
      <PayDialog key={paying?.member.id ?? 'none'} target={paying} onClose={() => setPaying(null)} />
      <IcsDialog open={icsOpen} onOpenChange={setIcsOpen} />
    </div>
  )
}
