// 表单里用到的几个小控件：标签输入、提醒天数、分段选择
import { Check, Plus, X } from 'lucide-react'
import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { REMIND_PRESETS, remindLabel } from './formModel'

/** 标签输入：回车或逗号添加，退格删除最后一个 */
export function TagInput({ value, onChange, placeholder, id, max = 20 }: {
  value: string[]
  onChange: (v: string[]) => void
  placeholder?: string
  id?: string
  max?: number
}) {
  const [draft, setDraft] = useState('')
  const add = (raw: string) => {
    const parts = raw.split(/[,，、\n]/).map((s) => s.trim()).filter(Boolean)
    if (!parts.length) return
    const next = [...value]
    for (const p of parts) if (!next.includes(p) && next.length < max) next.push(p.slice(0, 40))
    onChange(next)
    setDraft('')
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
      e.preventDefault()
      add(draft)
    } else if (e.key === 'Backspace' && !draft && value.length) {
      onChange(value.slice(0, -1))
    }
  }
  return (
    <div className="flex min-h-9 w-full flex-wrap items-center gap-1.5 rounded-[var(--radius-ctl)] border border-line bg-surface-2 px-2 py-1.5 transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25 hover:border-line-strong">
      {value.map((m, i) => (
        <span key={`${m}-${i}`} className="inline-flex h-6 items-center gap-1 rounded-md border border-line bg-surface-3 pr-0.5 pl-2 text-[12.5px] text-fg">
          {m}
          <button type="button" aria-label={`移除 ${m}`} onClick={() => onChange(value.filter((_, j) => j !== i))}
            className="grid size-5 place-items-center rounded text-muted hover:bg-line-strong hover:text-fg">
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKey}
        onBlur={() => add(draft)}
        placeholder={value.length ? '' : placeholder}
        className="h-6 min-w-24 flex-1 bg-transparent text-sm text-fg placeholder:text-faint focus:outline-none"
      />
    </div>
  )
}

/** 提前提醒天数：常用天数点选 + 自定义 */
export function RemindChips({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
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
    if (Number.isInteger(n) && n >= 0 && n <= 365) {
      if (!set.has(n)) onChange([...value, n].sort((a, b) => b - a))
      setCustom('')
    }
  }
  const extras = value.filter((n) => !REMIND_PRESETS.includes(n))
  const chips = [...REMIND_PRESETS, ...extras].sort((a, b) => b - a)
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

/** 分段选择（两三个选项的单选） */
export function Segmented<T extends string>({ value, onChange, options, className, size = 'md' }: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode; title?: string }[]
  className?: string
  size?: 'sm' | 'md'
}) {
  return (
    <div role="radiogroup" className={cn('inline-flex items-center gap-0.5 rounded-[var(--radius-ctl)] border border-line bg-surface-2 p-0.5', size === 'sm' ? 'h-8' : 'h-9', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          aria-label={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            'inline-flex h-full flex-1 items-center justify-center gap-1.5 rounded-[8px] px-2.5 text-[13px] whitespace-nowrap transition-colors [&>svg]:size-4',
            value === o.value ? 'bg-surface-3 text-fg shadow' : 'text-muted hover:text-fg',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** 表单分区标题 */
export function Section({ icon, title, desc, children, action }: { icon: ReactNode; title: string; desc?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="border-t border-line pt-4 first:border-t-0 first:pt-0">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-surface-3 text-soft [&>svg]:size-3.5">{icon}</span>
          <h4 className="text-[13.5px] font-semibold text-fg">{title}</h4>
          {desc && <span className="truncate text-[12px] text-faint">{desc}</span>}
        </div>
        {action}
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

// 注意：cn() 只是 clsx，不会合并冲突的 Tailwind 类，给 Button 追加颜色类会被变体自带的颜色盖掉。
// 下面两个按钮自带完整样式，用在需要「选中态」或「红色文字按钮」的地方。

/** 可切换的按钮（筛选、多选），选中时为强调色 */
export function ToggleButton({ active, icon, children, className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { active: boolean; icon?: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        'inline-flex h-9 shrink-0 items-center gap-2 rounded-[var(--radius-ctl)] border px-3.5 text-sm whitespace-nowrap transition-colors select-none [&>svg]:size-4',
        'disabled:cursor-not-allowed disabled:opacity-50',
        active ? 'border-accent/50 bg-accent-soft text-accent-strong hover:bg-accent/20' : 'border-line bg-surface-3 text-fg hover:bg-line-strong/70',
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  )
}

/** 红色文字的轻量按钮（删除） */
export function DangerTextButton({ icon, children, className, size = 'md', ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon?: ReactNode; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex shrink-0 items-center rounded-[var(--radius-ctl)] whitespace-nowrap text-late transition-colors select-none hover:bg-late-soft',
        'disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-8 gap-1.5 px-3 text-[13px] [&>svg]:size-3.5' : 'h-9 gap-2 px-3.5 text-sm [&>svg]:size-4',
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  )
}
