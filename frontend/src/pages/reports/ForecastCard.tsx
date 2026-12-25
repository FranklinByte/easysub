import { BarChart3 } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Subscription } from '@/api/types'
import { SubIcon } from '@/components/SubIcon'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState, Skeleton, Tabs } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { currencySymbol, money } from '@/lib/format'
import { addMonths, isBilling, monthEnd, monthStart, occurrencesBetween, ymLabel, ymOf, type Occurrence } from '../calendar/occurrences'

const MONTHS = 12

interface Row {
  key: string
  label: string
  full: string
  /** 1 月的柱子下面标年份 */
  year: number | null
  current: boolean
  total: number
  count: number
  top: Occurrence[]
  rest: number
}

/** 从本月起 12 个月，每月按周期推算的续费金额（基准货币）。本月含已经扣过的部分。 */
function buildForecast(subs: Subscription[], base: string, today: string): Row[] {
  const start = ymOf(today)
  return Array.from({ length: MONTHS }, (_, i) => {
    const ym = addMonths(start, i)
    const occ = occurrencesBetween(subs, monthStart(ym), monthEnd(ym), { base, today }).filter(isBilling)
    const sorted = [...occ].sort((a, b) => b.amount - a.amount)
    return {
      key: monthStart(ym),
      label: i === 0 ? '本月' : `${ym.month}月`,
      full: ymLabel(ym),
      year: i > 0 && ym.month === 1 ? ym.year : null,
      current: i === 0,
      total: Math.round(occ.reduce((n, o) => n + o.amount, 0) * 100) / 100,
      count: occ.length,
      top: sorted.slice(0, 4),
      rest: Math.max(0, sorted.length - 4),
    }
  })
}

function axisMoney(v: number, base: string) {
  const sym = currencySymbol(base).trim()
  if (Math.abs(v) >= 10_000) return `${sym}${Math.round(v / 1000) / 10}万`
  return `${sym}${Math.round(v).toLocaleString('zh-CN')}`
}

function ForecastTooltip({ row, base }: { row: Row; base: string }) {
  return (
    <div className="min-w-44 rounded-lg border border-line bg-surface-3 px-3 py-2.5 text-left text-[13px] shadow-[var(--shadow-pop)]">
      <div className="num text-[15px] font-semibold text-fg">{money(row.total, base)}</div>
      <div className="mt-0.5 text-muted">{row.full} · {row.count} 笔{row.current ? ' · 含本月已扣' : ' · 预估'}</div>
      {row.top.length > 0 && (
        <div className="mt-2 space-y-1 border-t border-line pt-2">
          {row.top.map((o) => (
            <div key={o.id} className="flex items-center gap-2">
              <SubIcon icon={o.sub.icon} name={o.sub.name} size={16} />
              <span className="min-w-0 flex-1 truncate text-soft">{o.sub.name}</span>
              <span className="num text-fg">{money(o.amount, base)}</span>
            </div>
          ))}
          {row.rest > 0 && <div className="text-faint">还有 {row.rest} 笔</div>}
        </div>
      )}
    </div>
  )
}

/** 纵轴上限：比最大值大一点的整数，四等分后刻度也好读 */
function niceTop(v: number) {
  if (!(v > 0)) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  const n = v / p
  return ([1, 2, 4, 6, 8, 10].find((x) => n <= x) ?? 10) * p
}

/** 自己画的柱状图：一种颜色，横向网格线，虚线标月均；鼠标移上去、键盘聚焦或手指点一下看这个月的明细 */
function Bars({ rows, avg, base }: { rows: Row[]; avg: number; base: string }) {
  const [active, setActive] = useState<number | null>(null)
  const top = niceTop(Math.max(avg, ...rows.map((r) => r.total)))
  const pct = (v: number) => `${(v / top) * 100}%`
  const row = active === null ? null : rows[active]
  return (
    <>
      <div className="h-[260px] pt-6 pr-2 pb-10 pl-14" role="group" aria-label={`未来 12 个月每月预估支出，月均 ${money(avg, base)}`}>
        <div className="relative h-full" onMouseLeave={() => setActive(null)}>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className={cn('absolute inset-x-0 border-t', i === 0 ? 'border-line-strong' : 'border-line')} style={{ bottom: `${i * 25}%` }}>
              <span className="num absolute right-full mr-2 -translate-y-1/2 text-[11px] whitespace-nowrap text-faint">{axisMoney((top / 4) * i, base)}</span>
            </div>
          ))}
          <div className="absolute inset-0 flex">
            {rows.map((r, i) => (
              <button
                key={r.key}
                type="button"
                aria-label={`${r.full}，${money(r.total, base)}，${r.count} 笔`}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                onClick={() => setActive(i)}
                className={cn('relative flex h-full min-w-0 flex-1 items-end justify-center', active === i && 'bg-surface-3/60')}
              >
                <span className={cn('w-[58%] max-w-6 rounded-t-[4px]', active === i ? 'bg-accent-strong' : 'bg-accent')} style={{ height: pct(r.total), minHeight: r.total > 0 ? 2 : 0 }} />
                <span className={cn('num absolute top-full mt-1.5 text-center text-[11px] leading-tight whitespace-nowrap text-muted', i % 2 === 1 && r.year === null && 'hidden sm:block')}>
                  {r.label}
                  {r.year !== null && <span className="block text-[10px] text-faint">{r.year}</span>}
                </span>
              </button>
            ))}
          </div>
          <div className="pointer-events-none absolute inset-x-0 border-t-[1.5px] border-dashed border-soft/70" style={{ bottom: pct(avg) }}>
            <span className="num absolute right-0 bottom-1 rounded-full border border-line-strong bg-surface px-2 text-[11px] leading-[17px] whitespace-nowrap text-soft">月均 {money(Math.round(avg), base)}</span>
          </div>
          {row && active !== null && (
            <div
              className="pointer-events-none absolute top-0 z-10 hidden px-1.5 sm:block"
              style={active < rows.length / 2 ? { left: `${((active + 1) / rows.length) * 100}%` } : { right: `${((rows.length - active) / rows.length) * 100}%` }}
            >
              <ForecastTooltip row={row} base={base} />
            </div>
          )}
        </div>
      </div>
      {/* 手机上没有悬停：点一下柱子，明细显示在图下面 */}
      {row && <div className="px-2 pb-2 sm:hidden"><ForecastTooltip row={row} base={base} /></div>}
    </>
  )
}

export function ForecastCard({ subs, base, today, loading }: { subs?: Subscription[]; base: string; today: string; loading: boolean }) {
  const [mode, setMode] = useState<'chart' | 'table'>('chart')
  const rows = useMemo(() => buildForecast(subs || [], base, today), [subs, base, today])
  const sum = rows.reduce((n, r) => n + r.total, 0)
  const avg = sum / MONTHS
  const peak = rows.reduce<Row | null>((m, r) => (!m || r.total > m.total ? r : m), null)
  const max = Math.max(1, ...rows.map((r) => r.total))

  if (loading) return <Skeleton className="h-[372px] rounded-[var(--radius-card)]" />

  return (
    <Card className="min-w-0">
      <CardHeader
        title="未来 12 个月支出（预估）"
        className="flex-wrap"
        desc={sum > 0 ? (
          <>按当前订阅和汇率推算，合计 <span className="num text-soft">{money(sum, base)}</span>，月均 <span className="num text-soft">{money(Math.round(avg * 100) / 100, base)}</span>{peak && peak.total > avg * 1.5 ? <>，{peak.full}最高</> : null}</>
        ) : '按当前订阅和汇率推算'}
        action={
          <Tabs value={mode} onChange={(v) => setMode(v as 'chart' | 'table')} items={[{ value: 'chart', label: '图表' }, { value: 'table', label: '明细' }]} />
        }
      />
      {sum === 0 ? (
        <EmptyState icon={<BarChart3 />} title="暂无可推算的续费" desc="添加周期订阅后，这里会按月显示接下来一年的支出" />
      ) : mode === 'chart' ? (
        <div className="px-2 pb-4 sm:px-4">
          <Bars rows={rows} avg={avg} base={base} />
          <p className="mt-1 px-2 text-[12.5px] text-faint">
            本月含已经扣过的部分；之后各月按每个订阅的周期从下次续费日往后推算，续费金额或汇率变化后会跟着变。
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto px-2 pb-3">
          <table className="w-full text-[14px]">
            <caption className="sr-only">未来 12 个月每月预估支出</caption>
            <thead>
              <tr className="text-left text-[13px] text-faint">
                <th className="px-2 py-2 font-normal sm:px-3">月份</th>
                <th className="px-2 py-2 text-right font-normal sm:px-3">笔数</th>
                <th className="px-2 py-2 text-right font-normal sm:px-3">金额</th>
                <th className="hidden px-3 py-2 font-normal md:table-cell">主要项目</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-t border-line hover:bg-surface-2">
                  <td className="px-2 py-2 whitespace-nowrap text-soft sm:px-3">
                    {r.full}{r.current && <span className="ml-1.5 text-[12px] text-faint">本月</span>}
                  </td>
                  <td className="num px-2 py-2 text-right text-muted sm:px-3">{r.count}</td>
                  <td className="px-2 py-2 text-right sm:px-3">
                    <div className="num text-fg">{money(r.total, base)}</div>
                    <div className="mt-1 ml-auto h-1 w-16 rounded-full bg-surface-3 sm:w-24">
                      <div className={cn('h-full rounded-full bg-accent')} style={{ width: `${(r.total / max) * 100}%` }} />
                    </div>
                  </td>
                  <td className="hidden w-full max-w-0 truncate px-3 py-2 text-[13px] text-muted md:table-cell">
                    {r.top.slice(0, 3).map((o) => o.sub.name).join('、')}{r.rest + Math.max(0, r.top.length - 3) > 0 ? ' 等' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
