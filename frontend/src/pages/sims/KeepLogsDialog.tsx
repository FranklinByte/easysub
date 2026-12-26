// 一张卡的保号记录：每次哪天保的、花了多少、截止日从哪天顺延到哪天；最近一条可以撤销
import { useMutation, useQuery } from '@tanstack/react-query'
import { History, ShieldCheck, Trash2, TriangleAlert, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import type { KeepLog, Subscription } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { Dialog, useConfirm } from '@/components/ui/Dialog'
import { EmptyState, Skeleton } from '@/components/ui/misc'
import { money, shortDate } from '@/lib/format'
import { keepActionLabel } from './model'
import { ActionIcon, keepLogsKey, useInvalidateSims } from './parts'

export function KeepLogsDialog({ sim, onClose, onKeep }: { sim: Subscription; onClose: () => void; onKeep: (s: Subscription) => void }) {
  const q = useQuery({ queryKey: keepLogsKey(sim.id), queryFn: () => api.get<KeepLog[]>(`/api/subscriptions/${sim.id}/keep-logs`) })
  const invalidate = useInvalidateSims()
  const confirm = useConfirm()
  const logs = q.data || []
  const latestId = logs.reduce((m, l) => Math.max(m, l.id), 0)
  const total = logs.reduce<Record<string, number>>((acc, l) => { acc[l.currency] = (acc[l.currency] || 0) + l.amount; return acc }, {})

  const del = useMutation({
    mutationFn: (id: number) => api.del<{ restored: boolean; next_renewal_date: string | null; auto_renew_off?: boolean }>(`/api/keep-logs/${id}`),
    onSuccess: (r) => {
      toast.success(r.restored ? `已撤销，截止日改回 ${shortDate(r.next_renewal_date)}${r.auto_renew_off ? '，并关掉了自动扣费' : ''}` : '已删除这条保号记录')
      invalidate()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const remove = async (l: KeepLog) => {
    const isLatest = l.id === latestId
    const ok = await confirm({
      title: isLatest ? '撤销最近这次保号？' : '删除这条保号记录？',
      desc: isLatest && l.prev_due
        ? `记录会删除，截止日改回 ${shortDate(l.prev_due)}（前提是截止日之后没手动改过）。`
        : '只删除这条记录，不会改截止日。',
      confirmText: isLatest ? '撤销' : '删除',
      danger: true,
    })
    if (ok) del.mutate(l.id)
  }

  const totals = Object.entries(total).filter(([, v]) => v > 0)

  return (
    <Dialog
      open
      onOpenChange={(o) => { if (!o) onClose() }}
      title="保号记录"
      desc={sim.name}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>关闭</Button>
          <Button variant="primary" icon={<ShieldCheck className="size-4" />} onClick={() => onKeep(sim)}>记一次保号</Button>
        </>
      }
    >
      {q.isLoading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 rounded-[var(--radius-card)]" />)}</div>
      ) : q.isError ? (
        <EmptyState icon={<TriangleAlert />} title="记录加载失败" desc={(q.error as Error).message} action={<Button onClick={() => q.refetch()}>重试</Button>} />
      ) : logs.length === 0 ? (
        <EmptyState icon={<History />} title="还没有保号记录" desc="每次保号后点「标记已保号」，这里会记下日期、费用和截止日的变化。" />
      ) : (
        <div>
          <p className="mb-3 text-[13px] text-muted">
            共 {logs.length} 次{totals.length > 0 && <>，累计花费 <span className="num text-soft">{totals.map(([c, v]) => money(v, c)).join(' + ')}</span></>}
          </p>
          <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-line">
            {logs.map((l) => (
              <li key={l.id} className="flex items-start gap-3 px-3.5 py-3">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-surface-3 text-soft">
                  <ActionIcon action={l.action} className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="num text-[14px] font-medium text-fg">{shortDate(l.done_on)}</span>
                    <span className="text-[13px] text-muted">{keepActionLabel(l.action)}</span>
                    {l.amount > 0 && <span className="num text-[13px] text-soft">{money(l.amount, l.currency)}</span>}
                  </div>
                  <div className="num mt-0.5 text-[13px] text-faint">
                    截止日 {l.prev_due ? shortDate(l.prev_due) : '未设'} → <span className="text-soft">{shortDate(l.new_due)}</span>
                    {l.balance != null && <> · 余额 {money(l.balance, l.currency)}</>}
                  </div>
                  {l.note && <div className="mt-0.5 text-[13px] break-words text-muted">{l.note}</div>}
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={l.id === latestId ? '撤销这次保号' : '删除这条记录'}
                  title={l.id === latestId ? '撤销这次保号' : '删除这条记录'}
                  disabled={del.isPending}
                  onClick={() => remove(l)}
                >
                  {l.id === latestId ? <Undo2 className="size-4" /> : <Trash2 className="size-4" />}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Dialog>
  )
}
