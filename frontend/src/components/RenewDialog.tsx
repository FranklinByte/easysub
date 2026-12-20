import { useMutation } from '@tanstack/react-query'
import { CalendarClock, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { useInvalidateSubscriptionData } from '@/api/hooks'
import type { Subscription } from '@/api/types'
import { addCycle, initialAnchor, todayYMD } from '@/lib/billing'
import { cn } from '@/lib/cn'
import { cycleLabel, shortDate } from '@/lib/format'
import { Button } from './ui/Button'
import { Dialog } from './ui/Dialog'
import { SubIcon } from './SubIcon'

type Mode = 'due' | 'today'

function preview(sub: Subscription, mode: Mode) {
  try {
    if (mode === 'due') return addCycle(sub.next_renewal_date || todayYMD(), sub.cycle, sub.cycle_count, sub.billing_anchor_day)
    const t = todayYMD()
    return addCycle(t, sub.cycle, sub.cycle_count, initialAnchor(sub.cycle, t, t))
  } catch { return null }
}

/** 标记已续费：常规循环（从原到期日顺延）或从今天起算（保号） */
export function RenewDialog({ sub, onClose }: { sub: Subscription | null; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>('due')
  const invalidate = useInvalidateSubscriptionData()
  const m = useMutation({
    mutationFn: (s: Subscription) => api.post<Subscription>(`/api/subscriptions/${s.id}/renew`, { mode }),
    onSuccess: (r) => {
      toast.success(`已续费「${r.name}」，下次到期 ${shortDate(r.next_renewal_date)}`)
      invalidate()
      onClose()
    },
    onError: (e: Error) => toast.error(e.message),
  })
  if (!sub) return null
  const options: { value: Mode; title: string; desc: string; icon: React.ReactNode }[] = [
    { value: 'due', title: '常规续费', desc: '从原到期日往后加一个周期，提前续费不会损失已付的时间', icon: <CalendarClock /> },
    { value: 'today', title: '从今天起算', desc: '从今天重新计算一个周期，适合保号卡、过期很久才续的服务', icon: <RotateCcw /> },
  ]
  return (
    <Dialog
      open={!!sub}
      onOpenChange={(o) => { if (!o) onClose() }}
      title="标记已续费"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>取消</Button>
          <Button variant="primary" loading={m.isPending} onClick={() => m.mutate(sub)}>确认续费</Button>
        </>
      }
    >
      <div className="mb-4 flex items-center gap-3">
        <SubIcon icon={sub.icon} name={sub.name} size={40} />
        <div className="min-w-0">
          <div className="truncate font-medium text-fg">{sub.name}</div>
          <div className="text-[12px] text-muted">{cycleLabel(sub.cycle, sub.cycle_count)} · 当前到期 {shortDate(sub.next_renewal_date)}</div>
        </div>
      </div>
      <div className="space-y-2">
        {options.map((o) => {
          const next = preview(sub, o.value)
          const active = mode === o.value
          return (
            <button
              key={o.value}
              onClick={() => setMode(o.value)}
              className={cn(
                'flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors',
                active ? 'border-accent bg-accent-soft' : 'border-line bg-surface-2 hover:border-line-strong',
              )}
            >
              <span className={cn('mt-0.5 [&>svg]:size-[18px]', active ? 'text-accent-strong' : 'text-muted')}>{o.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-fg">{o.title}</span>
                  {next && <span className="num text-[12px] text-soft">→ {shortDate(next)}</span>}
                </span>
                <span className="mt-0.5 block text-[12px] text-muted">{o.desc}</span>
              </span>
            </button>
          )
        })}
      </div>
    </Dialog>
  )
}
