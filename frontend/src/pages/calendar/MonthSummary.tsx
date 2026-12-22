import { TrendingDown, TrendingUp } from 'lucide-react'
import { SubIcon } from '@/components/SubIcon'
import { Card } from '@/components/ui/Card'
import { Tip } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { money, shortDate } from '@/lib/format'
import { isBilling, occTone, type Occurrence, type YM } from './occurrences'

/** 本月续费合计：总额、已过/待付进度、各状态金额、最大一笔 */
export function MonthSummary({ ym, items, prevTotal, today, base, hiddenCount }: {
  ym: YM
  items: Occurrence[]
  prevTotal: number
  today: string
  base: string
  hiddenCount: number
}) {
  const billing = items.filter(isBilling)
  const total = billing.reduce((n, o) => n + o.amount, 0)
  const by = (pred: (o: Occurrence) => boolean) => billing.filter(pred).reduce((n, o) => n + o.amount, 0)
  const paid = by((o) => o.kind === 'past')
  const overdue = by((o) => o.kind === 'due' && occTone(o, today) === 'late')
  const pending = by((o) => o.kind === 'due' && occTone(o, today) !== 'late')
  const projected = by((o) => o.kind === 'projected')
  const largest = billing.reduce<Occurrence | null>((m, o) => (!m || o.amount > m.amount ? o : m), null)
  const delta = total - prevTotal
  const paidPct = total > 0 ? (paid / total) * 100 : 0

  const rows = [
    { key: 'paid', label: '往期（推算已扣）', value: paid, dot: 'bg-faint', tip: '按周期从下次续费日往前推算，实际扣费以账单为准' },
    { key: 'overdue', label: '已过期未续费', value: overdue, dot: 'bg-late', tip: '已过续费日但还没标记续费' },
    { key: 'pending', label: '待续费', value: pending, dot: 'bg-fg', tip: '订阅上记录的下一次续费日' },
    { key: 'projected', label: '预估', value: projected, dot: 'border border-soft', tip: '按周期往后推算的续费，续费后会自动顺延' },
  ].filter((r) => r.value > 0)

  return (
    <Card className="p-5">
      <div className="flex items-baseline justify-between gap-3">
        <div className="text-[14px] text-muted">{ym.month}月续费合计</div>
        <div className="num text-[13px] text-faint">{billing.length} 笔</div>
      </div>
      <div className="mt-2 text-[28px] leading-none font-semibold tracking-tight text-fg">{money(total, base)}</div>
      <div className="mt-2 flex items-center gap-1.5 text-[13px] text-faint">
        {prevTotal === 0 && total === 0 ? '上月也没有续费' : delta === 0 ? '和上月持平' : (
          <>
            {delta > 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
            比上月{delta > 0 ? '多' : '少'} <span className="num text-soft">{money(Math.abs(Math.round(delta * 100) / 100), base)}</span>
            <span>（上月 {money(prevTotal, base)}）</span>
          </>
        )}
      </div>

      {total > 0 && (
        <>
          <Tip content={`已过 ${money(paid, base)}，占 ${Math.round(paidPct)}%`}>
            <div
              className="mt-4 h-2 overflow-hidden rounded-full bg-surface-3"
              role="meter"
              aria-label="本月已扣金额占比"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={paid}
            >
              <div className="h-full rounded-full bg-accent" style={{ width: `${paidPct}%` }} />
            </div>
          </Tip>
          <div className="mt-1.5 flex justify-between text-[12px] text-faint">
            <span>已过 {Math.round(paidPct)}%</span>
            <span>还要付 {money(total - paid, base)}</span>
          </div>

          <dl className="mt-4 space-y-2">
            {rows.map((r) => (
              <Tip key={r.key} content={r.tip}>
                <div className="flex cursor-default items-center gap-2 text-[14px]">
                  <span className={cn('size-2 shrink-0 rounded-full', r.dot)} />
                  <dt className="min-w-0 flex-1 truncate text-soft">{r.label}</dt>
                  <dd className="num shrink-0 text-fg">{money(r.value, base)}</dd>
                </div>
              </Tip>
            ))}
          </dl>

          {largest && (
            <div className="mt-4 flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface-2/60 px-3 py-2.5">
              <SubIcon icon={largest.sub.icon} name={largest.sub.name} size={30} />
              <div className="min-w-0 flex-1">
                <div className="text-[12px] text-faint">最大一笔 · {shortDate(largest.date)}</div>
                <div className="truncate text-[14px] text-fg">{largest.sub.name}</div>
              </div>
              <div className="num shrink-0 text-[14px] font-medium text-fg">{money(largest.amount, base)}</div>
            </div>
          )}
        </>
      )}

      {hiddenCount > 0 && (
        <p className="mt-3 text-[12.5px] text-faint">另有 {hiddenCount} 个订阅设置了不在日历显示，未计入。</p>
      )}
    </Card>
  )
}
