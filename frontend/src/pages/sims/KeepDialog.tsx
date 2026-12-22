// 已保号：哪天做的、花了多少、截止日怎么顺延、顺手更新余额
import { useMutation } from '@tanstack/react-query'
import { CalendarClock, RotateCcw } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import type { KeepFrom, KeepInput, KeepLog, Subscription } from '@/api/types'
import { CountryTag } from '@/components/CountryTag'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { todayYMD } from '@/lib/billing'
import { cn } from '@/lib/cn'
import { shortDate } from '@/lib/format'
import { extendLabel, keepActionLabel, keepPreview, simDueText, simStatus } from './model'
import { ActionIcon, SIM_TEXT_TONE, useInvalidateSims } from './parts'

/** 撤销这张卡最近的一条保号记录（toast 里的「撤销」按钮用） */
export async function undoLatestKeep(subId: number) {
  const list = await api.get<KeepLog[]>(`/api/subscriptions/${subId}/keep-logs`)
  const latest = [...list].sort((a, b) => b.id - a.id)[0]
  if (!latest) throw new Error('没有可撤销的保号记录')
  return api.del<{ restored: boolean; next_renewal_date: string | null }>(`/api/keep-logs/${latest.id}`)
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function KeepDialog({ sim, onClose }: { sim: Subscription | null; onClose: () => void }) {
  const today = todayYMD()
  const [doneOn, setDoneOn] = useState(today)
  const [amount, setAmount] = useState(() => (sim?.amount ? String(sim.amount) : '0'))
  const [balance, setBalance] = useState('')
  const [mode, setMode] = useState<KeepFrom>(() => sim?.keep_from || 'today')
  const [note, setNote] = useState('')
  const [err, setErr] = useState<{ amount?: string; date?: string; balance?: string }>({})
  const invalidate = useInvalidateSims()

  const mut = useMutation({
    mutationFn: (body: KeepInput) => api.post<KeepLog>(`/api/subscriptions/${sim!.id}/keep`, body),
    onSuccess: (log) => {
      invalidate()
      const name = sim!.name
      const subId = sim!.id
      toast.success(`「${name}」已保号，新截止日 ${shortDate(log.new_due)}`, {
        action: {
          label: '撤销',
          onClick: () => {
            undoLatestKeep(subId)
              .then((r) => toast.success(r.restored ? `已撤销，截止日改回 ${shortDate(r.next_renewal_date)}` : '已删除这条保号记录'))
              .catch((e: Error) => toast.error(e.message))
              .finally(() => invalidate())
          },
        },
      })
      onClose()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  if (!sim) return null
  const st = simStatus(sim, today)

  const submit = () => {
    const v = Number(amount)
    const b = Number(balance)
    const next = {
      amount: amount.trim() === '' || !Number.isFinite(v) || v < 0 ? '费用需要是不小于 0 的数字' : undefined,
      date: !doneOn ? '请选择保号日期' : doneOn > today ? '保号日期不能晚于今天' : undefined,
      balance: balance.trim() !== '' && !Number.isFinite(b) ? '余额需要是数字' : undefined,
    }
    setErr(next)
    if (next.amount || next.date || next.balance) return
    mut.mutate({ done_on: doneOn, mode, amount: round2(v), balance: balance.trim() === '' ? null : round2(b), note: note.trim() || undefined })
  }

  const ext = extendLabel(sim.cycle, sim.cycle_count)
  const options: { value: KeepFrom; title: string; desc: string; icon: ReactNode }[] = [
    {
      value: 'today', title: '从保号当天起算', icon: <RotateCcw />,
      desc: `从 ${doneOn ? shortDate(doneOn) : '保号那天'} 起再给 ${ext}，大多数卡是这样`,
    },
    {
      value: 'due', title: '从原截止日顺延', icon: <CalendarClock />,
      desc: sim.next_renewal_date ? `在 ${shortDate(sim.next_renewal_date)} 上再加 ${ext}，提前保号不浪费天数` : '还没有截止日，会从保号当天起算',
    },
  ]

  return (
    <Dialog
      open
      onOpenChange={(o) => { if (!o) onClose() }}
      title="记一次保号"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>取消</Button>
          <Button variant="primary" loading={mut.isPending} onClick={submit}>确认已保号</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); submit() }} className="space-y-4" noValidate>
        <div className="rounded-[var(--radius-card)] border border-line bg-surface-2/60 px-3.5 py-3">
          <div className="flex min-w-0 items-center gap-2">
            {sim.country && <CountryTag value={sim.country} compact className="text-[13px]" />}
            <span className="truncate font-medium text-fg">{sim.name}</span>
          </div>
          <div className="mt-1 flex items-start gap-1.5 text-[13px] text-soft">
            <ActionIcon action={sim.keep_action} className="mt-[3px] size-3.5 shrink-0 text-muted" />
            <span className="min-w-0">{keepActionLabel(sim.keep_action)}{sim.keep_detail ? `：${sim.keep_detail}` : ''}</span>
          </div>
          <div className={cn('num mt-1 text-[13px]', SIM_TEXT_TONE[st])}>
            当前截止 {sim.next_renewal_date ? shortDate(sim.next_renewal_date) : '未设'} · {simDueText(sim, today)}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="保号日期" htmlFor="keep-date" error={err.date}>
            <Input id="keep-date" type="date" value={doneOn} max={today} invalid={!!err.date} onChange={(e) => { setDoneOn(e.target.value); setErr((x) => ({ ...x, date: undefined })) }} />
          </Field>
          <Field label={`本次费用（${sim.currency}）`} htmlFor="keep-amount" error={err.amount}>
            <Input id="keep-amount" type="number" inputMode="decimal" step="0.01" min={0} value={amount} invalid={!!err.amount}
              onChange={(e) => { setAmount(e.target.value); setErr((x) => ({ ...x, amount: undefined })) }} className="num" />
          </Field>
        </div>

        <div className="space-y-2" role="radiogroup" aria-label="新截止日">
          <div className="text-[14px] font-medium text-soft">新截止日</div>
          {options.map((o) => {
            const next = doneOn ? keepPreview(sim, o.value, doneOn) : null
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

        <div className="grid grid-cols-2 gap-3">
          <Field label={`现在余额（${sim.currency}）`} htmlFor="keep-balance" error={err.balance}
            hint={sim.balance != null ? `上次记的是 ${sim.balance}` : '选填，不填就不改'}>
            <Input id="keep-balance" type="number" inputMode="decimal" step="0.01" value={balance} invalid={!!err.balance}
              onChange={(e) => { setBalance(e.target.value); setErr((x) => ({ ...x, balance: undefined })) }} placeholder="不改" className="num" />
          </Field>
          <Field label="备注" htmlFor="keep-note">
            <Input id="keep-note" value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} placeholder="选填" />
          </Field>
        </div>
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
    </Dialog>
  )
}
