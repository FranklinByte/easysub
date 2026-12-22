import { BarChart3 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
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
      label: i === 0 ? '本月' : ym.month === 1 ? `${String(ym.year).slice(2)}年1月` : `${ym.month}月`,
      full: ymLabel(ym),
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

function ForecastTooltip({ active, payload, base }: { active?: boolean; payload?: ReadonlyArray<{ payload?: unknown }>; base: string }) {
  const row = active && payload?.length ? (payload[0].payload as Row | undefined) : undefined
  if (!row) return null
  return (
    <div className="min-w-44 rounded-lg border border-line bg-surface-3 px-3 py-2.5 text-[13px] shadow-[var(--shadow-pop)]">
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

/** 均值参考线的标签：线右端一个小胶囊，写名称和数字 */
function AvgLabel({ viewBox, text }: { viewBox?: { x?: number; y?: number; width?: number }; text: string }) {
  if (!viewBox || viewBox.x == null || viewBox.y == null || viewBox.width == null) return null
  const w = [...text].reduce((n, ch) => n + (/[\x20-\x7e]/.test(ch) ? 6.4 : 11), 0) + 14
  const x = viewBox.x + viewBox.width - w
  const y = viewBox.y - 20
  return (
    <g pointerEvents="none">
      <rect x={x} y={y} width={w} height={17} rx={8.5} fill="var(--color-surface)" stroke="var(--color-line-strong)" />
      <text x={x + w / 2} y={y + 12} textAnchor="middle" fontSize={11} fill="var(--color-soft)">{text}</text>
    </g>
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
          <div className="h-[260px] w-full" role="img" aria-label={`未来 12 个月每月预估支出，月均 ${money(avg, base)}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} margin={{ top: 24, right: 8, bottom: 0, left: 0 }} barCategoryGap="22%">
                <CartesianGrid vertical={false} stroke="var(--color-line)" />
                <XAxis
                  dataKey="label"
                  axisLine={{ stroke: 'var(--color-line-strong)' }}
                  tickLine={false}
                  tick={{ fill: 'var(--color-muted)', fontSize: 11 }}
                  tickMargin={8}
                  minTickGap={6}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--color-faint)', fontSize: 11 }}
                  tickFormatter={(v: number) => axisMoney(v, base)}
                  width={56}
                  tickCount={5}
                />
                <Tooltip
                  cursor={{ fill: 'var(--color-surface-3)', opacity: 0.55 }}
                  content={(p) => <ForecastTooltip active={p.active} payload={p.payload} base={base} />}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="total"
                  name="支出"
                  fill="var(--color-accent)"
                  activeBar={{ fill: 'var(--color-accent-strong)' }}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={24}
                  isAnimationActive={false}
                />
                <ReferenceLine
                  y={avg}
                  stroke="var(--color-soft)"
                  strokeOpacity={0.7}
                  strokeWidth={1.5}
                  strokeDasharray="6 4"
                  ifOverflow="extendDomain"
                  label={(p: { viewBox?: { x?: number; y?: number; width?: number } }) => <AvgLabel viewBox={p.viewBox} text={`月均 ${money(Math.round(avg), base)}`} />}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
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
