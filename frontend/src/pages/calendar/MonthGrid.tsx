import { SubIcon } from '@/components/SubIcon'
import { Tip } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { money, shortDate, weekdayName } from '@/lib/format'
import { KIND_LABEL, isBilling, isKeepOcc, occTone, type OccTone, type Occurrence, type YM } from './occurrences'

export const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

// 所有标签都带 1px 边框（大多透明），这样虚线框的「预估」和其它标签一样高
export const chipTone: Record<OccTone, string> = {
  late: 'border-transparent bg-late-soft text-late',
  soon: 'border-transparent bg-soon-soft text-soon',
  ok: 'border-transparent bg-surface-3 text-fg',
  keep: 'border-transparent bg-accent-soft text-accent-strong',
  projected: 'border-dashed border-line-strong text-soft',
  past: 'border-transparent bg-surface-2 text-muted',
  deadline: 'border-transparent bg-info-soft text-info',
  // 收车费：和今天页一样，收 = 绿
  collect: 'border-transparent bg-ok-soft text-ok',
}

export const dotTone: Record<OccTone, string> = {
  late: 'bg-late',
  soon: 'bg-soon',
  ok: 'bg-fg',
  keep: 'bg-accent',
  projected: 'border border-soft bg-transparent',
  past: 'bg-faint',
  deadline: 'bg-info',
  collect: 'bg-ok',
}

/** 「收」字小方块，收车费事项的标记 */
export function CollectMark({ size = 16, round, className }: { size?: number; round?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('grid shrink-0 place-items-center bg-ok leading-none font-bold text-bg', className)}
      style={{ width: size, height: size, borderRadius: round ? '9999px' : Math.round(size * 0.28), fontSize: Math.round(size * (round ? 0.5 : 0.62)) }}
    >
      收
    </span>
  )
}

/** 「保」字小方块，手机卡保号事项的标记 */
export function KeepMark({ size = 16, round, className }: { size?: number; round?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('grid shrink-0 place-items-center bg-accent leading-none font-bold text-on-accent', className)}
      style={{ width: size, height: size, borderRadius: round ? '9999px' : Math.round(size * 0.28), fontSize: Math.round(size * (round ? 0.5 : 0.62)) }}
    >
      保
    </span>
  )
}

/** 事项名称：收车费显示车友名，其它显示订阅名 */
export function occName(o: Occurrence) {
  return o.kind === 'collect' && o.member ? o.member.name : o.sub.name
}

export interface GridCell {
  date: string
  day: number
  inMonth: boolean
  col: number
}

/** 一个格子里的事项：桌面端是图标 + 名称的小标签，手机端是彩色圆点 */
function Cell({ cell, items, today, selected, base, onSelect }: {
  cell: GridCell
  items: Occurrence[]
  today: string
  selected: boolean
  base: string
  onSelect: (date: string) => void
}) {
  const isToday = cell.date === today
  const weekend = cell.col >= 5
  const billing = items.filter(isBilling)
  const sum = billing.reduce((n, o) => n + o.amount, 0)
  // 超过 3 项时显示 2 项 + 「还有 N 项」，格子高度保持一致
  const shown = items.length > 3 ? items.slice(0, 2) : items
  const hidden = items.slice(shown.length)
  const dots = items.length > 4 ? items.slice(0, 3) : items
  const label = `${shortDate(cell.date)} ${weekdayName(cell.date)}${items.length ? `，${items.length} 项` : '，无安排'}${sum ? `，合计 ${money(sum, base)}` : ''}`

  return (
    <button
      type="button"
      onClick={() => onSelect(cell.date)}
      aria-label={label}
      aria-pressed={selected}
      aria-current={isToday ? 'date' : undefined}
      className={cn(
        'group relative flex min-h-[54px] min-w-0 flex-col items-stretch border-t border-line p-1 text-left transition-colors md:min-h-[112px] md:p-1.5',
        cell.col > 0 && 'border-l',
        weekend && !selected && 'bg-surface-2/40',
        selected ? 'bg-accent-soft' : 'hover:bg-surface-2',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset',
      )}
    >
      {selected && <span aria-hidden className="pointer-events-none absolute inset-0 ring-1 ring-accent/60 ring-inset" />}
      <div className="flex items-center justify-center gap-1 md:justify-between">
        {sum > 0 ? (
          <span className={cn('num hidden truncate pl-1 text-[12px] md:inline', cell.inMonth ? 'text-faint' : 'text-faint/60')}>
            {money(Math.round(sum), base, { compact: true })}
          </span>
        ) : <span className="hidden md:inline" />}
        <span
          className={cn(
            'num grid size-7 shrink-0 place-items-center rounded-full text-[14px] md:size-6 md:text-[13px]',
            isToday ? 'bg-now font-semibold text-on-now' : cell.inMonth ? (weekend ? 'text-soft' : 'text-fg') : 'text-faint',
          )}
        >
          {cell.day}
        </span>
      </div>

      {/* 桌面：标签 */}
      <div className={cn('mt-1 hidden min-w-0 flex-col gap-1 md:flex', !cell.inMonth && 'opacity-50')}>
        {shown.map((o) => {
          const tone = occTone(o, today)
          const keep = isKeepOcc(o)
          return (
            <span key={o.id} className={cn('flex min-w-0 items-center gap-1 rounded-md border py-px pr-1.5 pl-px text-[12.5px] leading-4 font-medium', chipTone[tone])}
              title={o.kind === 'collect' ? `收 ${occName(o)} 的车费 · ${o.sub.name}` : keep ? `保号 · ${o.sub.name}` : undefined}>
              {o.kind === 'collect' ? <CollectMark /> : keep ? <KeepMark /> : <SubIcon icon={o.sub.icon} name={o.sub.name} size={16} />}
              <span className="truncate">{occName(o)}</span>
            </span>
          )
        })}
        {hidden.length > 0 && (
          <Tip content={
            <div className="space-y-0.5">
              {hidden.map((o) => (
                <div key={o.id}>
                  {occName(o)}
                  <span className="text-muted"> · {o.kind === 'collect' ? `${KIND_LABEL[o.kind]} · ${o.sub.name}` : isKeepOcc(o) ? '保号' : KIND_LABEL[o.kind]}</span>
                </div>
              ))}
            </div>
          }>
            <span className="self-start rounded-md px-1.5 py-0.5 text-[12.5px] font-medium text-soft hover:bg-surface-3 hover:text-fg">还有 {hidden.length} 项</span>
          </Tip>
        )}
      </div>

      {/* 手机：圆点 */}
      {items.length > 0 && (
        <div aria-hidden className={cn('mt-1 flex items-center justify-center gap-[3px] md:hidden', !cell.inMonth && 'opacity-50')}>
          {dots.map((o) => <span key={o.id} className={cn('size-[6px] rounded-full', dotTone[occTone(o, today)])} />)}
          {items.length > dots.length && <span className="text-[9px] leading-none text-muted">+</span>}
        </div>
      )}
    </button>
  )
}

export function MonthGrid({ ym, cells, byDate, today, selected, base, onSelect }: {
  ym: YM
  cells: GridCell[]
  byDate: Map<string, Occurrence[]>
  today: string
  selected: string | null
  base: string
  onSelect: (date: string) => void
}) {
  return (
    <div aria-label={`${ym.year}年${ym.month}月`}>
      <div className="grid grid-cols-7" aria-hidden>
        {WEEKDAYS.map((d, i) => (
          <div key={d} className={cn('pt-1 pb-2 text-center text-[13px] font-medium md:pr-2.5 md:text-right', i >= 5 ? 'text-faint' : 'text-muted')}>
            <span className="hidden md:inline">周</span>{d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((c) => (
          <Cell key={c.date} cell={c} items={byDate.get(c.date) || []} today={today} selected={selected === c.date} base={base} onSelect={onSelect} />
        ))}
      </div>
    </div>
  )
}
