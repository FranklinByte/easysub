// 车队页的小部件：分段选择、提醒天数、车友头像 / 金额 / 缴费日
// 订阅页（pages/subscriptions）有同款控件，但那边正在改，这里单独放一份，避免互相影响。
import { Check, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { ShareMember } from '@/api/types'
import { StatusBadge } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { cycleSuffix, daysText, money, shortDate } from '@/lib/format'
import { MEMBER_BADGE, MEMBER_DAY_TONE, MEMBER_REMIND_PRESETS, MEMBER_STATUS_LABEL, memberBase, remindLabel, type MemberStatus } from './model'

/** 分段选择（两三个选项的单选） */
export function Segmented<T extends string>({ value, onChange, options, className }: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode }[]
  className?: string
}) {
  return (
    <div role="radiogroup" className={cn('inline-flex h-9 items-center gap-0.5 rounded-[var(--radius-ctl)] border border-line bg-surface-2 p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'inline-flex h-full flex-1 items-center justify-center gap-1.5 rounded-[8px] px-2.5 text-[13px] whitespace-nowrap transition-colors',
            value === o.value ? 'bg-surface-3 text-fg shadow' : 'text-muted hover:text-fg',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** 提前提醒天数：常用天数点选 + 自定义 */
export function RemindChips({ value, onChange, presets = MEMBER_REMIND_PRESETS }: { value: number[]; onChange: (v: number[]) => void; presets?: number[] }) {
  const [custom, setCustom] = useState('')
  const set = new Set(value)
  const toggle = (n: number) => {
    const next = new Set(set)
    if (next.has(n)) next.delete(n)
    else next.add(n)
    onChange([...next].sort((a, b) => b - a))
  }
  const addCustom = () => {
    const n = Number(custom)
    if (custom.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= 365) {
      if (!set.has(n)) onChange([...value, n].sort((a, b) => b - a))
      setCustom('')
    }
  }
  const chips = [...new Set([...presets, ...value])].sort((a, b) => b - a)
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chips.map((n) => {
        const on = set.has(n)
        return (
          <button
            key={n}
            type="button"
            aria-pressed={on}
            onClick={() => toggle(n)}
            className={cn(
              'num inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[12.5px] transition-colors',
              on ? 'border-accent/50 bg-accent-soft text-accent-strong' : 'border-line bg-surface-2 text-muted hover:border-line-strong hover:text-fg',
            )}
          >
            {on && <Check className="size-3" />}
            {remindLabel(n)}
          </button>
        )
      })}
      <span className="inline-flex h-7 items-center rounded-full border border-dashed border-line-strong bg-transparent pr-1 pl-2.5">
        <input
          type="number"
          min={0}
          max={365}
          inputMode="numeric"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom() } }}
          placeholder="自定义"
          aria-label="自定义提前天数"
          className="num h-full w-14 bg-transparent text-[12.5px] text-fg placeholder:text-faint focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        <button type="button" onClick={addCustom} aria-label="添加提醒天数" className="grid size-5 place-items-center rounded-full text-muted hover:bg-surface-3 hover:text-fg">
          <Plus className="size-3.5" />
        </button>
      </span>
    </div>
  )
}

/** 车友头像：名字首字的圆形 */
export function MemberAvatar({ name, off, size = 32, className }: { name: string; off?: boolean; size?: number; className?: string }) {
  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?'
  return (
    <span
      aria-hidden
      className={cn('grid shrink-0 place-items-center rounded-full border border-line bg-surface-3 font-semibold text-soft', off && 'text-faint', className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
    >
      {initial}
    </span>
  )
}

/** 车费：¥200/月，外币时下面一行 ≈ 基准货币 */
export function MemberAmount({ m, base, align = 'right', className }: { m: ShareMember; base: string; align?: 'left' | 'right'; className?: string }) {
  const showBase = m.currency !== base && m.amount > 0 && m.amount_in_base != null
  return (
    <div className={cn('min-w-0', align === 'right' ? 'text-right' : 'text-left', className)}>
      <div className="num text-sm font-semibold whitespace-nowrap text-fg">
        {m.amount > 0 ? money(m.amount, m.currency) : <span className="text-ok">免费</span>}
        <span className="text-[11px] font-normal text-faint">{cycleSuffix(m.cycle, m.cycle_count)}</span>
      </div>
      {showBase && <div className="num text-[11px] whitespace-nowrap text-faint">≈ {money(memberBase(m, base), base)}</div>}
    </div>
  )
}

export function MemberBadge({ status }: { status: MemberStatus }) {
  return <StatusBadge status={MEMBER_BADGE[status]}>{MEMBER_STATUS_LABEL[status]}</StatusBadge>
}

/** 下次缴费日的说法：不再提醒（已下车）/ 未设缴费日 / 3 天后 / 已过期 2 天 */
export function memberDueText(m: ShareMember, st: MemberStatus) {
  if (st === 'off') return '不再提醒'
  if (st === 'none') return '未设缴费日'
  return daysText(m.next_due_date)
}

export function MemberDue({ m, st, className }: { m: ShareMember; st: MemberStatus; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="num text-[13px] whitespace-nowrap text-fg">{m.next_due_date ? shortDate(m.next_due_date) : '—'}</div>
      <div className={cn('text-[11.5px] whitespace-nowrap', MEMBER_DAY_TONE[st])}>{memberDueText(m, st)}</div>
    </div>
  )
}
