import * as RTabs from '@radix-ui/react-tabs'
import * as RTooltip from '@radix-ui/react-tooltip'
import * as RDropdown from '@radix-ui/react-dropdown-menu'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import type { SubStatus } from '@/lib/format'
import { STATUS_LABEL } from '@/lib/format'

// ---------- Badge ----------
type Tone = 'default' | 'ok' | 'soon' | 'late' | 'info' | 'accent' | 'muted'
const toneCls: Record<Tone, string> = {
  default: 'bg-surface-3 text-soft',
  muted: 'bg-surface-2 text-muted',
  ok: 'bg-ok-soft text-ok',
  soon: 'bg-soon-soft text-soon',
  late: 'bg-late-soft text-late',
  info: 'bg-info-soft text-info',
  accent: 'bg-accent-soft text-accent-strong',
}
export function Badge({ tone = 'default', children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn('inline-flex h-[23px] items-center gap-1 rounded-[5px] px-1.5 font-medium text-[13px] leading-none whitespace-nowrap', toneCls[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}

const statusTone: Record<SubStatus, Tone> = { late: 'late', soon: 'soon', ok: 'ok', paused: 'muted', lifetime: 'info', collect: 'ok', none: 'muted' }
export function StatusBadge({ status, children }: { status: SubStatus; children?: ReactNode }) {
  return <Badge tone={statusTone[status]} dot>{children ?? STATUS_LABEL[status]}</Badge>
}

// ---------- Skeleton / Empty ----------
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-surface-3/70', className)} />
}

export function EmptyState({ icon, title, desc, action, className }: { icon?: ReactNode; title: ReactNode; desc?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      {icon && <div className="mb-3 grid size-12 place-items-center rounded-[var(--radius-card)] bg-surface-3 text-muted [&>svg]:size-6">{icon}</div>}
      <div className="text-[15px] font-medium text-fg">{title}</div>
      {desc && <p className="mt-1 max-w-sm text-[14px] text-muted">{desc}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

// ---------- Tabs ----------
export function Tabs({ value, onChange, items, className }: {
  value: string
  onChange: (v: string) => void
  items: { value: string; label: ReactNode; count?: number }[]
  className?: string
}) {
  return (
    <RTabs.Root value={value} onValueChange={onChange}>
      <RTabs.List className={cn('inline-flex max-w-full items-center gap-5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', className)}>
        {items.map((it) => (
          <RTabs.Trigger
            key={it.value}
            value={it.value}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 border-b-[3px] border-transparent text-[15px] whitespace-nowrap text-muted transition-colors hover:text-fg data-[state=active]:border-fg data-[state=active]:font-semibold data-[state=active]:text-fg"
          >
            {it.label}
            {it.count !== undefined && <span className="num text-[12px] text-faint">{it.count}</span>}
          </RTabs.Trigger>
        ))}
      </RTabs.List>
    </RTabs.Root>
  )
}

// ---------- Tooltip ----------
export function Tip({ content, children, side = 'top' }: { content: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  if (!content) return <>{children}</>
  return (
    <RTooltip.Root>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content side={side} sideOffset={6} className="z-[60] max-w-xs rounded-[6px] border border-white/15 bg-[#2c2621] px-2.5 py-1.5 text-[13px] text-[#f5efe6] shadow-[var(--shadow-pop)] [&_.text-muted]:text-[#f5efe6]/75 [&_.text-faint]:text-[#f5efe6]/60">
          {content}
        </RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  )
}

// ---------- Dropdown menu ----------
export interface MenuItem {
  label: ReactNode
  icon?: ReactNode
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
}
export function Menu({ trigger, items, align = 'end' }: { trigger: ReactNode; items: (MenuItem | 'sep')[]; align?: 'start' | 'end' }) {
  return (
    <RDropdown.Root modal={false}>
      <RDropdown.Trigger asChild>{trigger}</RDropdown.Trigger>
      <RDropdown.Portal>
        <RDropdown.Content align={align} sideOffset={6} collisionPadding={8} className="z-50 max-h-[min(60vh,var(--radix-dropdown-menu-content-available-height))] min-w-40 overflow-y-auto rounded-[var(--radius-card)] border border-line bg-surface p-1.5 shadow-[var(--shadow-pop)] data-[state=open]:animate-fade-in">
          {items.map((it, i) =>
            it === 'sep' ? (
              <RDropdown.Separator key={i} className="my-1 h-px bg-line" />
            ) : (
              <RDropdown.Item
                key={i}
                disabled={it.disabled}
                onSelect={it.onSelect}
                className={cn(
                  'flex cursor-pointer items-center gap-2 rounded-[6px] px-2.5 py-2 text-[15px] outline-none select-none [&>svg]:size-4',
                  'data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50',
                  it.danger ? 'text-late data-[highlighted]:bg-late-soft' : 'text-soft data-[highlighted]:bg-surface-3 data-[highlighted]:text-fg',
                )}
              >
                {it.icon}
                {it.label}
              </RDropdown.Item>
            ),
          )}
        </RDropdown.Content>
      </RDropdown.Portal>
    </RDropdown.Root>
  )
}

// ---------- Page header ----------
/** 页头站牌：撑满整屏宽的赭红色块，放标题、一句话说明和主要操作。children 放在说明下面（如关键数字） */
export function PageHeader({ title, desc, actions, children }: { title: ReactNode; desc?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="sign bleed mb-7 pt-5 pb-7 sm:pt-7 sm:pb-9">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-[30px] leading-[1.15] font-bold text-fg sm:text-[38px]">{title}</h1>
          {desc && <div className="mt-2 max-w-[46em] text-pretty text-[15px] text-muted sm:text-[16px]">{desc}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </header>
  )
}
