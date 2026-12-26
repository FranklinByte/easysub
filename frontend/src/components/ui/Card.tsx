import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-[var(--radius-card)] border border-line bg-surface', className)} {...rest} />
}

/** 时刻表风格的无框分栏：顶上粗线 + 标题与操作，和「今天」「车队」「账目」统一 */
export function SectionBlock({ title, desc, action, className, children }: {
  title: ReactNode
  desc?: ReactNode
  action?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section className={cn('min-w-0', className)}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3 border-t-[3px] border-fg pt-3">
        <div className="min-w-0">
          <h2 className="text-[20px] leading-snug font-bold text-fg">{title}</h2>
          {desc && <p className="mt-0.5 text-[14px] text-muted">{desc}</p>}
        </div>
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </div>
      {children}
    </section>
  )
}

export function CardHeader({ title, desc, action, className }: { title: ReactNode; desc?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-5 pt-4 pb-3', className)}>
      <div className="min-w-0">
        <h3 className="text-[17px] leading-snug font-bold text-fg">{title}</h3>
        {desc && <p className="mt-0.5 text-[14px] text-muted">{desc}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  )
}

/** 关键数字：上面一道粗线，下面是标签、大数字、说明。成排使用，不加框也不加图标 */
export function StatCard({ label, value, hint, tone = 'default', className }: {
  label: ReactNode
  value: ReactNode
  hint?: ReactNode
  /** 不再显示，保留只为兼容旧调用 */
  icon?: ReactNode
  tone?: 'default' | 'ok' | 'soon' | 'late' | 'info'
  className?: string
}) {
  const toneText = { default: 'text-fg', ok: 'text-fg', soon: 'text-soon', late: 'text-late', info: 'text-fg' }[tone]
  return (
    <div className={cn('min-w-0 border-t-[3px] pt-2.5', tone === 'late' ? 'border-late' : tone === 'soon' ? 'border-now' : 'border-fg', className)}>
      <div className="text-[14px] text-muted">{label}</div>
      <div className={cn('num mt-0.5 truncate text-[30px] leading-[1.15] font-semibold sm:text-[36px]', toneText)}>{value}</div>
      {hint && <div className="mt-1 line-clamp-2 text-[13px] text-muted">{hint}</div>}
    </div>
  )
}
