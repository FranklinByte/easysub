// 某位车友的收款记录：每一笔的日期、金额、备注、缴费日从哪天顺延到哪天；可以删除单笔
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowRight, ReceiptText, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { useMembers } from '@/api/hooks'
import type { ShareMember, SharePayment, Subscription } from '@/api/types'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { Dialog, useConfirm } from '@/components/ui/Dialog'
import { EmptyState, Skeleton, Tip } from '@/components/ui/misc'
import { money, shortDate } from '@/lib/format'
import { paymentsKey, useInvalidateMembers } from './hooks'
import { deleteRestoresDue, monthDay, round2 } from './model'
import { MemberAvatar } from './parts'

export function PaymentsDialog({ member: initial, sub, base, onClose, onPay }: {
  member: ShareMember
  sub?: Subscription | null
  base: string
  onClose: () => void
  /** 空列表时的「记一笔」入口 */
  onPay?: (m: ShareMember) => void
}) {
  // 删除后车友的累计和缴费日会变，从列表里取最新的那份
  const membersQ = useMembers()
  const m = membersQ.data?.find((x) => x.id === initial.id) ?? initial
  const q = useQuery({ queryKey: paymentsKey(m.id), queryFn: () => api.get<SharePayment[]>(`/api/members/${m.id}/payments`) })
  const invalidate = useInvalidateMembers()
  const confirm = useConfirm()
  const list = q.data || []

  const del = useMutation({
    mutationFn: (p: SharePayment) => api.del<ShareMember>(`/api/payments/${p.id}`),
    onSuccess: (r, p) => {
      const restored = r.next_due_date !== m.next_due_date
      toast.success(restored ? `已删除这笔收款，下次缴费日退回 ${monthDay(r.next_due_date)}` : `已删除 ${shortDate(p.paid_on)} 的这笔收款`)
      invalidate()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const remove = async (p: SharePayment) => {
    const restores = deleteRestoresDue(p, list, m)
    const ok = await confirm({
      title: `删除 ${shortDate(p.paid_on)} 收的 ${money(p.amount, p.currency)}？`,
      desc: restores
        ? `这是最近记的一笔，删除后下次缴费日会从 ${shortDate(p.new_due_date)} 退回到 ${shortDate(p.prev_due_date)}。`
        : '删除后不再计入累计已收，下次缴费日不变（只有删除最近记的那一笔、且之后没改过缴费日时，才会把缴费日退回去）。',
      confirmText: '删除',
      danger: true,
    })
    if (ok) del.mutate(p)
  }

  // 后端给的累计是折算成基准货币的；记录里各笔是车友自己的货币
  const sameCurrency = list.every((p) => p.currency === base)
  const listTotal = round2(list.reduce((n, p) => n + p.amount, 0))
  const currencies = [...new Set(list.map((p) => p.currency))]

  return (
    <Dialog
      open
      onOpenChange={(o) => { if (!o) onClose() }}
      title="收款记录"
      desc={
        <span className="flex min-w-0 items-center gap-1.5">
          <MemberAvatar name={m.name} size={18} />
          <span className="truncate">{m.name}{sub ? ` · ${sub.name}` : ''}</span>
          {sub && <SubIcon icon={sub.icon} name={sub.name} size={16} className="ml-0.5" />}
        </span>
      }
      size="md"
      footer={
        <>
          {onPay && m.is_active && <Button variant="secondary" className="mr-auto" onClick={() => onPay(m)}>记一笔</Button>}
          <Button variant="ghost" onClick={onClose}>关闭</Button>
        </>
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-card)] border border-line bg-line">
        <div className="bg-surface-2 px-3.5 py-2.5">
          <div className="text-[13px] text-faint">累计已收</div>
          <div className="num mt-0.5 text-[18px] font-semibold text-fg">
            {money(m.total_paid_in_base, base)}
          </div>
          {!sameCurrency && currencies.length === 1 && list.length > 0 && (
            <div className="num text-[12.5px] text-faint">原币 {money(listTotal, currencies[0])}</div>
          )}
        </div>
        <div className="bg-surface-2 px-3.5 py-2.5">
          <div className="text-[13px] text-faint">收款次数</div>
          <div className="num mt-0.5 text-[18px] font-semibold text-fg">{m.payment_count} <span className="text-[13px] font-normal text-faint">笔</span></div>
          <div className="text-[12.5px] text-faint">下次缴费 {m.next_due_date ? shortDate(m.next_due_date) : '未设'}</div>
        </div>
      </div>

      {q.isLoading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>
      ) : q.isError ? (
        <EmptyState icon={<ReceiptText />} title="收款记录加载失败" desc={(q.error as Error)?.message} action={<Button size="sm" onClick={() => q.refetch()}>重试</Button>} className="py-8" />
      ) : list.length === 0 ? (
        <EmptyState icon={<ReceiptText />} title="还没有收款记录" desc="点「已收款」记下的每一笔都会出现在这里" className="py-8" />
      ) : (
        <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-line">
          {list.map((p) => (
            <li key={p.id} className="flex items-start gap-3 px-3.5 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="num text-sm font-medium text-fg">{money(p.amount, p.currency)}</span>
                  <span className="num text-[13px] text-muted">{shortDate(p.paid_on)} 收</span>
                </div>
                {(p.prev_due_date || p.new_due_date) && (
                  <div className="num mt-0.5 flex items-center gap-1 text-[13px] text-faint">
                    缴费日 {p.prev_due_date ? shortDate(p.prev_due_date) : '未设'}
                    <ArrowRight className="size-3" />
                    <span className="text-soft">{shortDate(p.new_due_date)}</span>
                  </div>
                )}
                {p.note && <div className="mt-0.5 text-[13px] break-words text-soft">{p.note}</div>}
              </div>
              <Tip content="删除这笔">
                <Button variant="ghost" size="icon-sm" aria-label={`删除 ${shortDate(p.paid_on)} 的收款`} onClick={() => remove(p)} disabled={del.isPending}
                  className="hover:bg-late-soft hover:text-late">
                  <Trash2 className="size-3.5" />
                </Button>
              </Tip>
            </li>
          ))}
        </ul>
      )}
      {list.length > 1 && sameCurrency && (
        <div className="num mt-3 flex justify-between px-1 text-[13px] text-muted">
          <span>共 {list.length} 笔</span>
          <span>合计 <span className="font-medium text-fg">{money(listTotal, base)}</span></span>
        </div>
      )}
    </Dialog>
  )
}
