import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-[var(--radius-card)] border border-line bg-surface shadow-[var(--shadow-card)]', className)}
      {...rest}
    />
  )
}

export function CardHeader({ title, desc, action, className }: { title: ReactNode; desc?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-5 pt-4 pb-3', className)}>
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold text-fg">{title}</h3>
        {desc && <p className="mt-0.5 text-[13px] text-muted">{desc}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  )
}

/** 顶部统计卡片：标题 + 大数字 + 小注释 + 右上角图标 */
export function StatCard({ label, value, hint, icon, tone = 'default', className }: {
  label: ReactNode
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  tone?: 'default' | 'ok' | 'soon' | 'late' | 'info'
  className?: string
}) {
  const toneText = { default: 'text-fg', ok: 'text-ok', soon: 'text-soon', late: 'text-late', info: 'text-info' }[tone]
  const toneIcon = {
    default: 'bg-surface-3 text-soft', ok: 'bg-ok-soft text-ok', soon: 'bg-soon-soft text-soon',
    late: 'bg-late-soft text-late', info: 'bg-info-soft text-info',
  }[tone]
  return (
    <Card className={cn('relative overflow-hidden p-4 sm:p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[13px] text-muted">{label}</div>
          <div className={cn('num mt-2 truncate text-[22px] leading-none font-semibold tracking-tight sm:text-[26px]', toneText)}>{value}</div>
          {hint && <div className="mt-2 line-clamp-2 text-[12px] text-faint">{hint}</div>}
        </div>
        {icon && <div className={cn('hidden size-10 shrink-0 place-items-center rounded-xl sm:grid [&>svg]:size-5', toneIcon)}>{icon}</div>}
      </div>
    </Card>
  )
}
