// 渠道表单里反复用到的小部件：遮住显示的密钥输入、URL 列表、请求头列表、数字输入、分段切换、折叠说明。
import { ChevronDown, CircleAlert, CircleCheck, Eye, EyeOff, Info, Lock, Plus, TriangleAlert, Undo2, X } from 'lucide-react'
import { useId, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { Badge } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import type { WebhookHeader } from './types'

/** 两列网格：按表单区域宽度（容器查询）切换，窄时一列 */
export function FormGrid({ children, cols = 2, className }: { children: ReactNode; cols?: 2 | 3; className?: string }) {
  return <div className={cn('grid gap-4', cols === 3 ? '@2xl:grid-cols-3' : '@xl:grid-cols-2', className)}>{children}</div>
}

/** 带显示/隐藏按钮的密码框 */
export function RevealInput({ id, value, onChange, placeholder, autoFocus, inputRef, className, ariaLabel }: {
  id?: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  autoFocus?: boolean
  inputRef?: React.Ref<HTMLInputElement>
  className?: string
  ariaLabel?: string
}) {
  const [show, setShow] = useState(false)
  return (
    <div className={cn('relative min-w-0', className)}>
      <Input
        ref={inputRef}
        id={id}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoComplete="new-password"
        spellCheck={false}
        aria-label={ariaLabel}
        className="pr-9"
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        className="absolute inset-y-0 right-0 grid w-9 place-items-center text-faint transition-colors hover:text-soft"
        aria-label={show ? '隐藏' : '显示'}
        tabIndex={-1}
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  )
}

/**
 * 密钥输入：已保存的值默认遮住，只显示「已保存」；要改得先点「更换」或「清除」。
 * 没动过时，提交的就是加载时的原值，保存其它字段不会把它清空。
 */
export function SecretInput({ id, value, saved, onChange, placeholder }: {
  id?: string
  value: string
  saved: string
  onChange: (v: string) => void
  placeholder?: string
}) {
  const [editing, setEditing] = useState(false)
  const [lastSaved, setLastSaved] = useState(saved)
  const ref = useRef<HTMLInputElement>(null)
  // 保存成功后（已保存的值变了）回到遮住状态
  if (saved !== lastSaved) {
    setLastSaved(saved)
    setEditing(false)
  }
  // 外部把值改回已保存的值（比如点了「撤销」）时，也回到遮住状态
  const [lastValue, setLastValue] = useState(value)
  if (value !== lastValue) {
    setLastValue(value)
    if (value === saved && editing) setEditing(false)
  }
  const hasSaved = (saved || '').trim() !== ''
  const locked = hasSaved && value === saved && !editing

  if (locked) {
    return (
      <div className="flex min-w-0 items-center gap-2">
        <div
          id={id}
          className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-[var(--radius-ctl)] border border-line bg-surface-2/60 px-3"
        >
          <Lock className="size-3.5 shrink-0 text-ok" />
          <span className="truncate text-[14px] tracking-[0.25em] text-muted select-none" aria-hidden>••••••••</span>
          <Badge tone="ok" className="ml-auto shrink-0">已保存</Badge>
        </div>
        <Button size="sm" onClick={() => { setEditing(true); onChange(''); requestAnimationFrame(() => ref.current?.focus()) }}>更换</Button>
        <Button size="sm" variant="ghost" className="px-2.5 hover:text-late" onClick={() => { setEditing(false); onChange('') }}>清除</Button>
      </div>
    )
  }

  const changed = hasSaved && value !== saved
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 items-center gap-2">
        <RevealInput
          id={id}
          inputRef={ref}
          value={value}
          onChange={onChange}
          placeholder={changed ? '输入新的值' : placeholder}
          className="flex-1"
        />
        {changed && (
          <Button size="sm" variant="ghost" icon={<Undo2 className="size-3.5" />} onClick={() => { setEditing(false); onChange(saved) }}>
            恢复
          </Button>
        )}
      </div>
      {changed && (
        <p className={cn('text-[13px]', value === '' && !editing ? 'text-soon' : 'text-muted')}>
          {value === ''
            ? editing ? '输入新的值；留空保存会删除原来保存的值' : '已清空，保存后会删除原来保存的值'
            : '保存后会替换原来保存的值'}
        </p>
      )}
    </div>
  )
}

/** 数字输入：允许清空（提交 null，后端会用默认值） */
export function NumberInput({ id, value, onChange, min, max, placeholder, className }: {
  id?: string
  value: number | null
  onChange: (v: number | null) => void
  min?: number
  max?: number
  placeholder?: string
  className?: string
}) {
  const [text, setText] = useState(value === null || value === undefined ? '' : String(value))
  const [last, setLast] = useState(value)
  if (value !== last) {
    setLast(value)
    setText(value === null || value === undefined ? '' : String(value))
  }
  return (
    <Input
      id={id}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      placeholder={placeholder}
      value={text}
      className={cn('num', className)}
      onChange={(e) => {
        const t = e.target.value
        setText(t)
        const n = t.trim() === '' ? null : Number(t)
        const v = n === null || Number.isNaN(n) ? null : n
        setLast(v)
        onChange(v)
      }}
    />
  )
}

/** 可增删的 URL 列表（Bark / Webhook） */
export function UrlListEditor({ label, urls, onChange, placeholder, emptyText, hint }: {
  label: string
  urls: string[]
  onChange: (urls: string[]) => void
  placeholder?: string
  emptyText: string
  hint?: ReactNode
}) {
  const baseId = useId()
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[14px] font-medium text-soft">{label}</span>
        <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => onChange([...urls, ''])}>添加地址</Button>
      </div>
      {urls.length === 0 ? (
        <button
          type="button"
          onClick={() => onChange([''])}
          className="rounded-[var(--radius-ctl)] border border-dashed border-line-strong px-3 py-3 text-center text-[14px] text-muted transition-colors hover:border-muted hover:text-soft"
        >
          {emptyText}
        </button>
      ) : (
        <div className="flex flex-col gap-2">
          {urls.map((u, i) => (
            <div key={i} className="flex min-w-0 items-center gap-2">
              <span className="num w-4 shrink-0 text-right text-[13px] text-faint">{i + 1}</span>
              <Input
                id={`${baseId}-${i}`}
                aria-label={`${label} ${i + 1}`}
                value={u}
                placeholder={placeholder}
                spellCheck={false}
                onChange={(e) => onChange(urls.map((x, j) => (j === i ? e.target.value : x)))}
              />
              <Button variant="ghost" size="icon" aria-label={`删除第 ${i + 1} 个地址`} className="hover:bg-late-soft hover:text-late"
                onClick={() => onChange(urls.filter((_, j) => j !== i))}>
                <X className="size-4" />
              </Button>
            </div>
          ))}
        </div>
      )}
      {hint && <p className="text-[13px] text-faint">{hint}</p>}
    </div>
  )
}

/** 自定义请求头（Webhook） */
export function HeaderListEditor({ headers, onChange }: { headers: WebhookHeader[]; onChange: (h: WebhookHeader[]) => void }) {
  const set = (i: number, patch: Partial<WebhookHeader>) => onChange(headers.map((h, j) => (j === i ? { ...h, ...patch } : h)))
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[14px] font-medium text-soft">自定义请求头</span>
        <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => onChange([...headers, { key: '', value: '' }])}>添加请求头</Button>
      </div>
      {headers.length === 0 ? (
        <p className="text-[13px] text-faint">可选。比如需要鉴权时加一个 Authorization。Content-Type 和签名头由系统设置，不能覆盖。</p>
      ) : (
        <div className="flex flex-col gap-2">
          {headers.map((h, i) => (
            <div key={i} className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] items-center gap-2">
              <Input aria-label={`请求头 ${i + 1} 名称`} value={h.key} placeholder="Authorization" spellCheck={false} className="font-mono text-[14px]"
                onChange={(e) => set(i, { key: e.target.value })} />
              <RevealInput ariaLabel={`请求头 ${i + 1} 值`} value={h.value} placeholder="值" onChange={(v) => set(i, { value: v })} />
              <Button variant="ghost" size="icon" aria-label={`删除请求头 ${i + 1}`} className="hover:bg-late-soft hover:text-late"
                onClick={() => onChange(headers.filter((_, j) => j !== i))}>
                <X className="size-4" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** 分段切换（企业微信推送方式等） */
export function Segmented<T extends string>({ value, onChange, options, ariaLabel }: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode; desc?: ReactNode }[]
  ariaLabel?: string
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="grid gap-2 @lg:grid-cols-2">
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex min-w-0 items-start gap-2.5 rounded-[var(--radius-card)] border px-3 py-2.5 text-left transition-colors',
              on ? 'border-accent/60 bg-accent-soft' : 'border-line bg-surface-2 hover:border-line-strong',
            )}
          >
            <span className={cn('mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border', on ? 'border-accent' : 'border-line-strong')}>
              {on && <span className="size-2 rounded-full bg-accent" />}
            </span>
            <span className="min-w-0">
              <span className={cn('block text-[14px] font-medium', on ? 'text-fg' : 'text-soft')}>{o.label}</span>
              {o.desc && <span className="mt-0.5 block text-[13px] leading-relaxed text-muted">{o.desc}</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** 折叠的配置说明 */
export function HelpBox({ title, children, defaultOpen = false }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="min-w-0 rounded-[var(--radius-card)] border border-line bg-surface-2/50">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-[14px] font-medium text-soft transition-colors hover:text-fg"
      >
        <span className="flex items-center gap-2"><Info className="size-4 text-info" />{title}</span>
        <ChevronDown className={cn('size-4 shrink-0 text-faint transition-transform duration-200', open && 'rotate-180')} />
      </button>
      {open && <div className="min-w-0 border-t border-line px-3.5 py-3 text-[14px] leading-relaxed text-soft">{children}</div>}
    </div>
  )
}

/** 有序步骤列表 */
export function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="flex flex-col gap-2">
      {items.map((s, i) => (
        <li key={i} className="flex gap-2.5">
          <span className="num mt-px grid size-5 shrink-0 place-items-center rounded-full bg-surface-3 text-[12px] font-medium text-soft">{i + 1}</span>
          <span className="min-w-0 [overflow-wrap:anywhere] [&_b]:font-semibold [&_b]:text-fg">{s}</span>
        </li>
      ))}
    </ol>
  )
}

/** 代码片段（窄屏在自身容器里横向滚动，不撑宽页面） */
export function CodeBlock({ children }: { children: string }) {
  return (
    <pre className="my-2 max-w-full overflow-x-auto rounded-lg border border-line bg-bg/60 px-3 py-2.5 font-mono text-[13px] leading-relaxed whitespace-pre text-fg">
      {children}
    </pre>
  )
}

/** 提示条：成功结果 / 警告 / 错误 / 说明 */
export function Notice({ tone = 'info', title, children, action, className }: {
  tone?: 'ok' | 'soon' | 'late' | 'info'
  title?: ReactNode
  children?: ReactNode
  action?: ReactNode
  className?: string
}) {
  const Icon = { ok: CircleCheck, soon: TriangleAlert, late: CircleAlert, info: Info }[tone]
  const cls = {
    ok: 'border-ok/25 bg-ok-soft [&_.ic]:text-ok',
    soon: 'border-soon/25 bg-soon-soft [&_.ic]:text-soon',
    late: 'border-late/25 bg-late-soft [&_.ic]:text-late',
    info: 'border-info/25 bg-info-soft [&_.ic]:text-info',
  }[tone]
  return (
    <div className={cn('flex min-w-0 items-start gap-2.5 rounded-[var(--radius-card)] border px-3.5 py-2.5 text-[14px]', cls, className)}>
      <Icon className="ic mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {title && <div className="font-medium text-fg">{title}</div>}
        {children && <div className={cn('text-soft', title && 'mt-0.5')}>{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}
