// 设置页各分区共用的小部件和工具函数（只在设置页内部使用）
import { Check, Copy, Eye, EyeOff } from 'lucide-react'
import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Field'
import { Tip } from '@/components/ui/misc'
import { cn } from '@/lib/cn'

// ---------------------------------------------------------------------------
// 复制到剪贴板：自托管常见 http 局域网访问，navigator.clipboard 不可用时退回 execCommand
// ---------------------------------------------------------------------------
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch { /* 退回下面的方式 */ }
  try {
    // 放进当前对话框里，避免被对话框的焦点锁定抢走选区
    const host = (document.activeElement?.closest('[role="dialog"]') as HTMLElement | null) || document.body
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.top = '0'
    ta.style.opacity = '0'
    host.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}

export function CopyButton({ text, label, className, variant = 'secondary', size, toastText }: {
  text: string
  label?: string
  className?: string
  variant?: 'secondary' | 'ghost' | 'outline' | 'primary'
  size?: 'sm' | 'md' | 'icon-sm' | 'icon'
  toastText?: string
}) {
  const [done, setDone] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const onClick = async () => {
    const ok = await copyText(text)
    if (!ok) { toast.error('复制失败，请手动选中复制'); return }
    if (toastText) toast.success(toastText)
    setDone(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setDone(false), 1600)
  }
  const icon = done ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />
  if (!label) {
    return (
      <Tip content={done ? '已复制' : '复制'}>
        <Button variant={variant} size={size || 'icon-sm'} onClick={onClick} aria-label="复制" className={className}>{icon}</Button>
      </Tip>
    )
  }
  return (
    <Button variant={variant} size={size || 'sm'} onClick={onClick} icon={icon} className={className}>
      {done ? '已复制' : label}
    </Button>
  )
}

// ---------------------------------------------------------------------------
// 卡片：左上角带图标的标题区
// ---------------------------------------------------------------------------
type Tone = 'default' | 'accent' | 'ok' | 'soon' | 'late' | 'info'
const toneTile: Record<Tone, string> = {
  default: 'bg-surface-3 text-soft',
  accent: 'bg-accent-soft text-accent-strong',
  ok: 'bg-ok-soft text-ok',
  soon: 'bg-soon-soft text-soon',
  late: 'bg-late-soft text-late',
  info: 'bg-info-soft text-info',
}

export function Panel({ icon, tone = 'default', title, desc, action, children, className, bodyClassName }: {
  icon?: ReactNode
  tone?: Tone
  title: ReactNode
  desc?: ReactNode
  action?: ReactNode
  children?: ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <Card className={cn('min-w-0', className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 px-5 pt-5 pb-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {icon && <div className={cn('grid size-9 shrink-0 place-items-center rounded-[var(--radius-card)] [&>svg]:size-[18px]', toneTile[tone])}>{icon}</div>}
          <div className="min-w-0 pt-0.5">
            <h3 className="text-[15px] leading-snug font-semibold text-fg">{title}</h3>
            {desc && <p className="mt-0.5 text-[14px] leading-relaxed text-muted">{desc}</p>}
          </div>
        </div>
        {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
      </div>
      {children !== undefined && <div className={cn('px-5 pb-5', bodyClassName)}>{children}</div>}
    </Card>
  )
}

// ---------------------------------------------------------------------------
// 提示框
// ---------------------------------------------------------------------------
const noticeTone: Record<'info' | 'ok' | 'soon' | 'late' | 'muted', { box: string; title: string }> = {
  info: { box: 'border-info/25 bg-info-soft', title: 'text-info' },
  ok: { box: 'border-ok/25 bg-ok-soft', title: 'text-ok' },
  soon: { box: 'border-soon/25 bg-soon-soft', title: 'text-soon' },
  late: { box: 'border-late/25 bg-late-soft', title: 'text-late' },
  muted: { box: 'border-line bg-surface-2/70', title: 'text-fg' },
}
export function Notice({ tone = 'muted', icon, title, children, className }: {
  tone?: keyof typeof noticeTone
  icon?: ReactNode
  title?: ReactNode
  children?: ReactNode
  className?: string
}) {
  const t = noticeTone[tone]
  return (
    <div className={cn('flex gap-2.5 rounded-[var(--radius-card)] border px-3.5 py-3 text-[14px] leading-relaxed', t.box, className)}>
      {icon && <span className={cn('mt-[3px] shrink-0 [&>svg]:size-4', t.title)}>{icon}</span>}
      <div className="min-w-0 text-soft">
        {title && <div className={cn('font-medium', t.title)}>{title}</div>}
        {children && <div className={cn(title && 'mt-0.5')}>{children}</div>}
      </div>
    </div>
  )
}

/** 键值列表：左标签右数值 */
export function KV({ items }: { items: { k: ReactNode; v: ReactNode; hidden?: boolean }[] }) {
  return (
    <dl className="divide-y divide-line">
      {items.filter((i) => !i.hidden).map((it, i) => (
        <div key={i} className="flex items-baseline justify-between gap-4 py-2.5 text-[14px] first:pt-0 last:pb-0">
          <dt className="shrink-0 text-muted">{it.k}</dt>
          <dd className="num min-w-0 text-right break-words text-fg">{it.v}</dd>
        </div>
      ))}
    </dl>
  )
}

/** 代码块 + 复制按钮 */
export function CodeBlock({ code, label }: { code: string; label?: string }) {
  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-bg/60">
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-1.5">
        <span className="text-[13px] text-faint">{label}</span>
        <CopyButton text={code} variant="ghost" />
      </div>
      <pre className="overflow-x-auto px-3 py-2.5 font-mono text-[13px] leading-relaxed text-soft"><code>{code}</code></pre>
    </div>
  )
}

/** 密码框：右侧可切换明文显示 */
export function PasswordInput({ className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <Input {...rest} type={show ? 'text' : 'password'} className={cn('pr-10', className)} />
      <button
        type="button"
        tabIndex={-1}
        onClick={() => setShow((v) => !v)}
        className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-md text-faint transition-colors hover:bg-surface-3 hover:text-fg"
        aria-label={show ? '隐藏密码' : '显示密码'}
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  )
}

/** 选文件按钮（隐藏的 input） */
export function FileButton({ accept, onFile, children, icon, variant = 'secondary', disabled, className }: {
  accept?: string
  onFile: (file: File) => void
  children: ReactNode
  icon?: ReactNode
  variant?: 'secondary' | 'outline' | 'primary' | 'ghost'
  disabled?: boolean
  className?: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button variant={variant} icon={icon} disabled={disabled} onClick={() => ref.current?.click()} className={className}>{children}</Button>
      <input
        ref={ref}
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) onFile(f)
        }}
      />
    </>
  )
}

// ---------------------------------------------------------------------------
// Emoji 选择：常用图标 + 可直接输入
// ---------------------------------------------------------------------------
export const EMOJI_PRESETS = [
  '📺', '🎬', '🎵', '🎧', '🎮', '🤖', '🧠', '🖥️', '☁️', '🌐', '📱', '📡',
  '💳', '🏦', '💰', '🧾', '📚', '📰', '📖', '💪', '🏋️', '🧩', '🛠️', '🔒',
  '🛡️', '🔑', '📦', '🛒', '🏠', '🚗', '✈️', '🍔', '☕', '🎨', '📷', '💼',
  '📈', '🎁', '❤️', '⭐', '🔔', '🐳',
]

export function EmojiPicker({ value, onChange, presets = EMOJI_PRESETS }: { value: string; onChange: (v: string) => void; presets?: string[] }) {
  return (
    <div className="grid grid-cols-8 gap-1 rounded-[var(--radius-card)] border border-line bg-surface-2/60 p-1.5 sm:grid-cols-12">
      {presets.map((e) => (
        <button
          key={e}
          type="button"
          onClick={() => onChange(e)}
          aria-label={`选择 ${e}`}
          className={cn(
            'grid aspect-square place-items-center rounded-lg text-[18px] transition-colors hover:bg-surface-3',
            value === e && 'bg-accent-soft ring-1 ring-accent/50',
          )}
        >
          {e}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// 工具函数
// ---------------------------------------------------------------------------
export function errText(e: unknown, fallback = '操作失败') {
  return e instanceof Error && e.message ? e.message : fallback
}

/** 货币名是「人民币 Chinese Yuan」这种中英格式，只取中文部分 */
export function cnName(name: string | null | undefined) {
  if (!name) return ''
  const m = /^([^A-Za-z]*[\u3400-\u9fff][^A-Za-z]*?)\s+[A-Za-z]/.exec(name)
  return m ? m[1].trim() : name
}

/** 十六进制颜色加透明度，用于分类色块底色 */
export function tint(color: string | null | undefined, alpha = 0.16) {
  if (!color) return undefined
  let hex = color.trim()
  if (/^#[0-9a-f]{3}$/i.test(hex)) hex = '#' + hex.slice(1).split('').map((c) => c + c).join('')
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return undefined
  return hex + Math.round(alpha * 255).toString(16).padStart(2, '0')
}

export function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export function todayStamp() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 读取 JSON 备份文件（去掉 BOM）；不是 JSON 时抛出可读的错误 */
export async function readJsonFile(file: File): Promise<unknown> {
  const text = (await file.text()).replace(/^\uFEFF/, '')
  try {
    return JSON.parse(text)
  } catch {
    throw new Error('这不是有效的 JSON 备份文件')
  }
}

export function saveJsonFile(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 生成随机密码（去掉易混淆字符） */
export function randomPassword(len = 14) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const arr = new Uint32Array(len)
  crypto.getRandomValues(arr)
  return Array.from(arr, (n) => chars[n % chars.length]).join('')
}
