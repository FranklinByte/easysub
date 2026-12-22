// 记一笔车费：金额、收款日期、下次缴费日怎么顺延、备注。车队页、仪表盘、日历共用。
import { useMutation } from '@tanstack/react-query'
import { CalendarClock, RotateCcw } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import type { ShareMember, SharePayInput, SharePayment, Subscription } from '@/api/types'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { todayYMD } from '@/lib/billing'
import { cn } from '@/lib/cn'
import { cycleLabel, daysText, shortDate } from '@/lib/format'
import { useInvalidateMembers } from './hooks'
import { latestPayment, monthDay, payPreview, round2, type PayMode } from './model'
import { MemberAvatar } from './parts'

export interface PayTarget {
  member: ShareMember
  /** 母号，用来显示图标和名称 */
  sub?: Subscription | null
}

/** 撤销最近记的一笔（toast 里的「撤销」按钮用） */
async function undoLatest(memberId: number) {
  const list = await api.get<SharePayment[]>(`/api/members/${memberId}/payments`)
  const latest = latestPayment(list)
  if (!latest) throw new Error('没有可撤销的收款记录')
  return api.del<ShareMember>(`/api/payments/${latest.id}`)
}

export function PayDialog({ target, onClose }: { target: PayTarget | null; onClose: () => void }) {
  const m = target?.member
  const today = todayYMD()
  const [amount, setAmount] = useState(() => (m ? String(m.amount) : ''))
  const [paidOn, setPaidOn] = useState(today)
  const [mode, setMode] = useState<PayMode>('due')
  const [note, setNote] = useState('')
  const [amountErr, setAmountErr] = useState('')
  const [dateErr, setDateErr] = useState('')
  const invalidate = useInvalidateMembers()

  const mut = useMutation({
    mutationFn: (body: SharePayInput) => api.post<ShareMember>(`/api/members/${m!.id}/pay`, body),
    onSuccess: (r) => {
      invalidate()
      toast.success(`已记录 ${r.name} 的车费，下次 ${monthDay(r.next_due_date)}`, {
        action: {
          label: '撤销',
          onClick: () => {
            undoLatest(r.id)
              .then((u) => toast.success(`已撤销这笔收款，下次缴费日 ${monthDay(u.next_due_date)}`))
              .catch((e: Error) => toast.error(e.message))
              .finally(() => invalidate())
          },
        },
      })
      onClose()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  if (!target || !m) return null
  const sub = target.sub

  const submit = () => {
    const v = Number(amount)
    const aErr = amount.trim() === '' || !Number.isFinite(v) || v < 0 ? '金额需要是不小于 0 的数字' : ''
    const dErr = !paidOn ? '请选择收款日期' : paidOn > today ? '收款日期不能晚于今天' : ''
    setAmountErr(aErr)
    setDateErr(dErr)
    if (aErr || dErr) return
    mut.mutate({ amount: round2(v), paid_on: paidOn, mode, note: note.trim() || null })
  }

  const options: { value: PayMode; title: string; desc: string; icon: ReactNode }[] = [
    {
      value: 'due', title: '按原缴费日顺延', icon: <CalendarClock />,
      desc: m.next_due_date ? `从 ${shortDate(m.next_due_date)} 往后加一个周期，提前或晚交都不改变缴费日` : '还没有缴费日，会从今天起算',
    },
    { value: 'today', title: '从今天起算', desc: '从今天重新算一个周期，适合中途上车、断了很久才续的车友', icon: <RotateCcw /> },
  ]

  return (
    <Dialog
      open
      onOpenChange={(o) => { if (!o) onClose() }}
      title="记一笔车费"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>取消</Button>
          <Button variant="primary" loading={mut.isPending} onClick={submit}>确认已收款</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); submit() }} className="space-y-4" noValidate>
        <div className="flex items-center gap-3">
          <div className="relative shrink-0">
            <MemberAvatar name={m.name} size={40} />
            {sub && <SubIcon icon={sub.icon} name={sub.name} size={20} className="absolute -right-1.5 -bottom-1 border-2 border-surface" />}
          </div>
          <div className="min-w-0">
            <div className="truncate font-medium text-fg">{m.name}{sub && <span className="font-normal text-muted"> · {sub.name}</span>}</div>
            <div className="text-[13px] text-muted">
              {cycleLabel(m.cycle, m.cycle_count)} · 当前缴费日 {m.next_due_date ? `${shortDate(m.next_due_date)}（${daysText(m.next_due_date)}）` : '未设'}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label={`收到金额（${m.currency}）`} htmlFor="pay-amount" error={amountErr || undefined}>
            <Input
              id="pay-amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min={0}
              value={amount}
              autoFocus
              invalid={!!amountErr}
              onChange={(e) => { setAmount(e.target.value); setAmountErr('') }}
              className="num"
            />
          </Field>
          <Field label="收款日期" htmlFor="pay-date" error={dateErr || undefined}>
            <Input id="pay-date" type="date" value={paidOn} max={today} invalid={!!dateErr} onChange={(e) => { setPaidOn(e.target.value); setDateErr('') }} />
          </Field>
        </div>

        <div className="space-y-2" role="radiogroup" aria-label="下次缴费日">
          <div className="text-[14px] font-medium text-soft">下次缴费日</div>
          {options.map((o) => {
            const next = payPreview(m, o.value, today)
            const active = mode === o.value
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setMode(o.value)}
                className={cn(
                  'flex w-full items-start gap-3 rounded-[var(--radius-card)] border p-3 text-left transition-colors',
                  active ? 'border-accent bg-accent-soft' : 'border-line bg-surface-2 hover:border-line-strong',
                )}
              >
                <span className={cn('mt-0.5 [&>svg]:size-[18px]', active ? 'text-accent-strong' : 'text-muted')}>{o.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-fg">{o.title}</span>
                    {next && <span className="num shrink-0 text-[13px] text-soft">→ {shortDate(next)}</span>}
                  </span>
                  <span className="mt-0.5 block text-[13px] text-muted">{o.desc}</span>
                </span>
              </button>
            )
          })}
        </div>

        <Field label="备注" htmlFor="pay-note">
          <Input id="pay-note" value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} placeholder="选填，如 微信转账、一次交了两个月" />
        </Field>
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
    </Dialog>
  )
}
