// 表单里用到的几个小控件：标签输入、提醒天数、分段选择、带建议的输入、国家/地区选择
import { Check, ChevronDown, List, PencilLine, Plus, Search, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { CountryTag } from '@/components/CountryTag'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { cn } from '@/lib/cn'
import { isKnownCountry } from '@/lib/countries'
import { REMIND_PRESETS, remindLabel } from './formModel'
import { filterCountries } from './model'

// 弹出列表打开时，外层容器带 data-popup-open。表单弹窗的 onEscapeKeyDown 据此先收起列表，而不是关掉整个弹窗。
export const POPUP_OPEN_ATTR = 'data-popup-open'

/** 按 Esc 时焦点是否在一个打开的弹出列表里（给 Dialog 的 onEscapeKeyDown 用） */
export function isInOpenPopup(target: EventTarget | null) {
  return target instanceof Element && !!target.closest(`[${POPUP_OPEN_ATTR}]`)
}

/** 带建议列表的文本输入：可以从已有的值里选，也可以直接输入新的（例如商家） */
export function SuggestInput({ id, value, onChange, suggestions, label, placeholder, maxLength }: {
  id?: string
  value: string
  onChange: (v: string) => void
  suggestions: string[]
  /** 建议列表的无障碍名称 */
  label: string
  placeholder?: string
  maxLength?: number
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const listId = useId()
  const q = value.trim().toLowerCase()
  const items = useMemo(
    () => (q ? suggestions.filter((s) => s.toLowerCase().includes(q) && s.toLowerCase() !== q) : suggestions),
    [suggestions, q],
  )
  const shown = open && items.length > 0

  useEffect(() => {
    if (shown && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [shown, active, listId])

  const pick = (v: string) => { onChange(v); setOpen(false); setActive(-1) }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && items.length) {
      e.preventDefault()
      setOpen(true)
      setActive((i) => (i + 1) % items.length)
    } else if (e.key === 'ArrowUp' && shown) {
      e.preventDefault()
      setActive((i) => (i <= 0 ? items.length - 1 : i - 1))
    } else if (e.key === 'Enter' && shown && active >= 0) {
      e.preventDefault()
      pick(items[active])
    } else if (e.key === 'Escape' && shown) {
      setOpen(false)
      setActive(-1)
    }
  }

  return (
    <div className="relative" {...{ [POPUP_OPEN_ATTR]: shown ? '' : undefined }}>
      <Input
        id={id}
        role="combobox"
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1) }}
        onFocus={() => setOpen(true)}
        onBlur={() => { setOpen(false); setActive(-1) }}
        onKeyDown={onKey}
      />
      {shown && (
        <div id={listId} role="listbox" aria-label={label}
          className="absolute top-full right-0 left-0 z-20 mt-1 max-h-56 overflow-y-auto rounded-[var(--radius-card)] border border-line bg-surface-2 p-1 shadow-[var(--shadow-pop)]">
          {items.map((s, i) => (
            <div
              key={s}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(s)}
              className={cn('cursor-pointer truncate rounded-lg px-2.5 py-1.5 text-[14px]', i === active ? 'bg-surface-3 text-fg' : 'text-soft')}
            >
              {s}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** 国家/地区选择：可搜索的列表（代码 + 中文名）；不在列表里的选「其它」手动填写 */
export function CountryPicker({ id, value, onChange }: { id?: string; value: string; onChange: (v: string) => void }) {
  const [custom, setCustom] = useState(() => !!value.trim() && !isKnownCountry(value.trim()))
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const wrapRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const customRef = useRef<HTMLInputElement>(null)
  const focusCustom = useRef(false)
  const listId = useId()

  const q = query.trim()
  const matches = useMemo(() => filterCountries(query), [query])
  const exact = !!q && matches.some((c) => c.code.toLowerCase() === q.toLowerCase() || c.name === q)
  const typedOther = !!q && !exact
  const total = matches.length + 1 // 最后一项是「其它」
  const selectedCode = isKnownCountry(value.trim()) ? value.trim().toUpperCase() : null

  const close = (refocus: boolean) => {
    setOpen(false)
    setQuery('')
    setActive(0)
    if (refocus) triggerRef.current?.focus()
  }
  /** 打开列表，高亮当前选中的国家（搜索框为空时 matches 就是完整列表） */
  const openList = () => {
    setQuery('')
    setActive(Math.max(0, filterCountries('').findIndex((c) => c.code === selectedCode)))
    setOpen(true)
  }

  // 点到外面就收起
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) { setOpen(false); setQuery(''); setActive(0) }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  // 打开时让整个列表露出来（弹窗内容会滚动）
  useEffect(() => { if (open) panelRef.current?.scrollIntoView({ block: 'nearest' }) }, [open])
  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active, listId])
  useEffect(() => {
    if (custom && focusCustom.current) { focusCustom.current = false; customRef.current?.focus() }
  }, [custom])

  const choose = (i: number) => {
    if (i < matches.length) {
      onChange(matches[i].code)
      close(true)
      return
    }
    // 「其它」：搜索框里有列表外的文字就直接用它，否则切到手动填写
    onChange(typedOther ? q : '')
    setOpen(false)
    setQuery('')
    setActive(0)
    focusCustom.current = true
    setCustom(true)
  }

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % total) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i - 1 + total) % total) }
    else if (e.key === 'Enter') { e.preventDefault(); choose(Math.min(active, total - 1)) }
    else if (e.key === 'Escape') close(true)
    else if (e.key === 'Tab') close(false)
  }

  if (custom) {
    return (
      <div className="flex gap-2">
        <Input
          ref={customRef}
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={64}
          placeholder="填写国家/地区，如 迪拜、北欧"
          autoComplete="off"
          className="min-w-0 flex-1"
        />
        <Button variant="secondary" size="icon" aria-label="从列表选择国家/地区" title="从列表选择"
          onClick={() => { setCustom(false); openList() }}>
          <List className="size-4" />
        </Button>
      </div>
    )
  }

  return (
    <div ref={wrapRef} className="relative" {...{ [POPUP_OPEN_ATTR]: open ? '' : undefined }}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); openList() } }}
        className={cn(
          'flex h-9 w-full items-center gap-2 rounded-[var(--radius-ctl)] border border-line bg-surface-2 pl-3 text-left text-sm text-fg transition-colors',
          'hover:border-line-strong focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none',
          value ? 'pr-16' : 'pr-9',
          open && 'border-accent ring-2 ring-accent/25',
        )}
      >
        {value ? <CountryTag value={value} className="min-w-0 overflow-hidden" /> : <span className="text-faint">未设置</span>}
      </button>
      <ChevronDown className={cn('pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted transition-transform', open && 'rotate-180')} />
      {value && (
        <button type="button" aria-label="清除国家/地区" onClick={() => { onChange(''); close(true) }}
          className="absolute top-1/2 right-8 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted hover:bg-surface-3 hover:text-fg">
          <X className="size-3.5" />
        </button>
      )}
      {open && (
        <div ref={panelRef} className="absolute top-full right-0 left-0 z-20 mt-1 overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface-2 shadow-[var(--shadow-pop)]">
          <div className="relative border-b border-line p-1.5">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-3.5 -translate-y-1/2 text-faint" />
            <input
              autoFocus
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(0) }}
              onKeyDown={onKey}
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={`${listId}-${active}`}
              aria-label="搜索国家/地区"
              placeholder="搜索名称或代码，如 日本、JP"
              maxLength={64}
              autoComplete="off"
              spellCheck={false}
              className="h-8 w-full rounded-lg bg-surface-3/60 pr-2 pl-8 text-[14px] text-fg placeholder:text-faint focus:outline-none"
            />
          </div>
          <div id={listId} role="listbox" aria-label="国家/地区" className="max-h-56 overflow-y-auto p-1">
            {matches.map((c, i) => (
              <div
                key={c.code}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={selectedCode === c.code}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(i)}
                className={cn('flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[14px]', active === i ? 'bg-surface-3 text-fg' : 'text-soft')}
              >
                <span className="num w-7 shrink-0 rounded-[4px] border border-line-strong bg-surface-3 text-center text-[11px] leading-[16px] font-semibold tracking-wide text-soft">{c.code}</span>
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                {selectedCode === c.code && <Check className="size-3.5 shrink-0 text-accent" />}
              </div>
            ))}
            {!matches.length && <div className="px-2 py-1.5 text-[13px] text-faint">列表里没有「{q}」</div>}
            <div className="mx-1 my-1 h-px bg-line" />
            <div
              id={`${listId}-${matches.length}`}
              role="option"
              aria-selected={false}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(matches.length)}
              onClick={() => choose(matches.length)}
              className={cn('flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[14px]', active === matches.length ? 'bg-surface-3 text-fg' : 'text-muted')}
            >
              <PencilLine className="size-3.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{typedOther ? `其它：使用「${q}」` : '其它（手动填写）'}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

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
        <span key={`${m}-${i}`} className="inline-flex h-6 items-center gap-1 rounded-md border border-line bg-surface-3 pr-0.5 pl-2 text-[13px] text-fg">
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
              'num inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[13px] transition-colors',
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
          className="num h-full w-14 bg-transparent text-[13px] text-fg placeholder:text-faint focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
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
            'inline-flex h-full flex-1 items-center justify-center gap-1.5 rounded-[8px] px-2.5 text-[14px] whitespace-nowrap transition-colors [&>svg]:size-4',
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
          <h4 className="text-[14px] font-semibold text-fg">{title}</h4>
          {desc && <span className="truncate text-[13px] text-faint">{desc}</span>}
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
        active ? 'border-fg bg-surface-2 font-semibold text-fg' : 'border-line-strong bg-surface text-fg hover:border-fg',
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
        size === 'sm' ? 'h-8 gap-1.5 px-3 text-[14px] [&>svg]:size-3.5' : 'h-9 gap-2 px-3.5 text-sm [&>svg]:size-4',
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  )
}
