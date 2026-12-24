// 记一次付款：哪天付的、付了多少、下次什么时候；下面是这个订阅的付款记录，最近一条可以撤销
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Undo2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { useInvalidateSubscriptionData } from '@/api/hooks'
import type { RenewalLog, Subscription } from '@/api/types'
import { addCycle, initialAnchor, todayYMD } from '@/lib/billing'
import { cn } from '@/lib/cn'
import { cycleLabel, daysText, money, shortDate } from '@/lib/format'
import { Button } from './ui/Button'
import { Dialog } from './ui/Dialog'
import { Field, Input } from './ui/Field'
import { SubIcon } from './SubIcon'

type Mode = 'due' | 'today'
type Undone = { restored: boolean; next_renewal_date: string | null; auto_renew_off: boolean }

function preview(sub: Subscription, mode: Mode, paidOn: string) {
  try {
    if (mode === 'due' && sub.next_renewal_date) return addCycle(sub.next_renewal_date, sub.cycle, sub.cycle_count, sub.billing_anchor_day)
    return addCycle(paidOn, sub.cycle, sub.cycle_count, initialAnchor(sub.cycle, paidOn, paidOn))
  } catch { return null }
}

const undoText = (r: Undone) => r.restored
  ? `已撤销，续费日改回 ${shortDate(r.next_renewal_date)}${r.auto_renew_off ? '，并关掉了自动扣款' : ''}`
  : '已删除这条记录'

export function RenewDialog({ sub, onClose }: { sub: Subscription | null; onClose: () => void }) {
  const today = todayYMD()
  const qc = useQueryClient()
  const invalidate = useInvalidateSubscriptionData()
  const [mode, setMode] = useState<Mode>('due')
  const [paidOn, setPaidOn] = useState(today)
  const [amount, setAmount] = useState(() => (sub ? String(sub.amount) : ''))
  const [note, setNote] = useState('')
  const sim = !!sub?.keep_action
  const history = useQuery({
    queryKey: ['renewals', sub?.id],
    queryFn: () => api.get<RenewalLog[]>(`/api/subscriptions/${sub!.id}/renewals`),
    enabled: !!sub && !sim,
  })
  const refresh = () => { invalidate(); qc.invalidateQueries({ queryKey: ['renewals'] }); qc.invalidateQueries({ queryKey: ['keep-logs'] }) }

  const undo = useMutation({
    mutationFn: (id: number) => api.del<Undone>(`/api/renewals/${id}`),
    onSuccess: (r) => { toast.success(undoText(r)); refresh() },
    onError: (e: Error) => toast.error(e.message),
  })
  const save = useMutation({
    mutationFn: (s: Subscription) => api.post<Subscription>(`/api/subscriptions/${s.id}/renew`, { mode, paid_on: paidOn, amount: Number(amount), note: note.trim() || null }),
    onSuccess: async (r) => {
      refresh()
      onClose()
      const latest = sim ? null : (await api.get<RenewalLog[]>(`/api/subscriptions/${r.id}/renewals`).catch(() => [])).sort((a, b) => b.id - a.id)[0]
      toast.success(`「${r.name}」已付，下次 ${shortDate(r.next_renewal_date)}`, latest ? { action: { label: '撤销', onClick: () => undo.mutate(latest.id) } } : undefined)
    },
    onError: (e: Error) => toast.error(e.message),
  })
  if (!sub) return null

  const bad = amount.trim() === '' || !Number.isFinite(Number(amount)) || Number(amount) < 0
  const options: { value: Mode; title: string; desc: string }[] = [
    { value: 'due', title: '按原来的日子顺延', desc: '提前付、晚付都不改变每期的日子' },
    { value: 'today', title: '从付款那天重新算', desc: '断了一阵才续、或换了套餐时用' },
  ]
  const logs = [...(history.data || [])].sort((a, b) => b.id - a.id)

  return (
    <Dialog
      open
      onOpenChange={(o) => { if (!o) onClose() }}
      title="标记已付"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>取消</Button>
          <Button variant="primary" loading={save.isPending} disabled={bad || !paidOn || paidOn > today} onClick={() => save.mutate(sub)}>确认已付</Button>
        </>
      }
    >
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (!bad) save.mutate(sub) }}>
        <div className="flex items-center gap-3">
          <SubIcon icon={sub.icon} name={sub.name} size={40} />
          <div className="min-w-0">
            <div className="truncate text-[17px] font-semibold text-fg">{sub.name}</div>
            <div className="text-[14px] text-muted">{cycleLabel(sub.cycle, sub.cycle_count)}，这期 {shortDate(sub.next_renewal_date)}（{daysText(sub.next_renewal_date)}）</div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`付了多少（${sub.currency}）`} htmlFor="rn-amount" error={bad ? '填不小于 0 的数字' : undefined}>
            <Input id="rn-amount" type="number" inputMode="decimal" step="0.01" min={0} value={amount} invalid={bad} onChange={(e) => setAmount(e.target.value)} className="num text-[17px]" />
          </Field>
          <Field label="哪天付的" htmlFor="rn-date" error={paidOn > today ? '不能晚于今天' : undefined}>
            <Input id="rn-date" type="date" value={paidOn} max={today} onChange={(e) => setPaidOn(e.target.value)} />
          </Field>
        </div>
        <div className="space-y-2" role="radiogroup" aria-label="下次续费日">
          {options.map((o) => {
            const next = paidOn ? preview(sub, o.value, paidOn) : null
            const on = mode === o.value
            return (
              <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => setMode(o.value)}
                className={cn('flex w-full items-center justify-between gap-3 rounded-[var(--radius-card)] border px-3.5 py-2.5 text-left transition-colors', on ? 'border-accent bg-accent-soft' : 'border-line-strong hover:border-muted')}>
                <span className="min-w-0"><span className="block text-[15px] font-medium text-fg">{o.title}</span><span className="block text-[13px] text-muted">{o.desc}</span></span>
                {next && <span className="shrink-0 text-right text-[13px] text-muted">下次<span className="num block text-[18px] leading-tight font-semibold text-fg">{shortDate(next)}</span></span>}
              </button>
            )
          })}
        </div>
        <Field label="备注" htmlFor="rn-note"><Input id="rn-note" value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} placeholder="选填，如 黑五优惠、用了礼品卡" /></Field>
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
      {logs.length > 0 && (
        <section className="mt-6">
          <h3 className="text-[15px] font-bold text-fg">付款记录</h3>
          <ul className="mt-1 divide-y divide-line border-t border-line">
            {logs.slice(0, 12).map((l, i) => (
              <li key={l.id} className="flex items-center gap-3 py-2 text-[14px]">
                <span className="num w-[92px] shrink-0 text-[15px] text-fg">{shortDate(l.paid_on)}</span>
                <span className="num text-[15px] font-semibold text-fg">{money(l.amount, l.currency)}</span>
                <span className="min-w-0 flex-1 truncate text-muted">{l.source === 'auto' ? '自动扣款' : ''}{l.note ? `${l.source === 'auto' ? '，' : ''}${l.note}` : ''}</span>
                {i === 0 && <Button size="sm" variant="ghost" icon={<Undo2 className="size-3.5" />} loading={undo.isPending} onClick={() => undo.mutate(l.id)}>撤销</Button>}
              </li>
            ))}
          </ul>
          {logs.length > 12 && <p className="mt-2 text-[13px] text-muted">只显示最近 12 条，共 {logs.length} 条</p>}
        </section>
      )}
    </Dialog>
  )
}
