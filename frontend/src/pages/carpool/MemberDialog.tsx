// 添加 / 编辑车友
import { useMutation } from '@tanstack/react-query'
import { AlertTriangle } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { useCurrencies } from '@/api/hooks'
import type { Cycle, ShareMember, Subscription } from '@/api/types'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { Dialog, useConfirm } from '@/components/ui/Dialog'
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/Field'
import { SwitchRow } from '@/components/ui/Switch'
import { todayYMD } from '@/lib/billing'
import { cycleLabel, cycleSuffix, daysText, money, monthlyAmount, shortDate } from '@/lib/format'
import { useInvalidateMembers } from './hooks'
import { normalizeContact } from '@/lib/contact'
import {
  blankMemberForm, memberFormFrom, memberPayload, remindHint, round2, validateMemberForm, type MemberForm, type MemberFormErrors,
} from './model'
import { RemindChips, Segmented } from './parts'

export type MemberTarget =
  | { mode: 'create'; sub: Subscription; /** 添加空位 */ vacant?: boolean }
  | { mode: 'edit'; sub: Subscription; member: ShareMember; /** 空位有人上车：清掉占位名字，填车友信息 */ fill?: boolean }

const CYCLES: { value: Cycle; label: string }[] = [
  { value: 'day', label: '天' }, { value: 'week', label: '周' }, { value: 'month', label: '月' }, { value: 'year', label: '年' },
]

export function MemberDialog({ target, onClose, onSaved }: {
  target: MemberTarget
  onClose: () => void
  onSaved?: (m: ShareMember) => void
}) {
  const isEdit = target.mode === 'edit'
  const sub = target.sub
  const filling = target.mode === 'edit' && !!target.fill
  const initial = useRef<MemberForm>(
    target.mode === 'edit'
      ? filling
        ? { ...memberFormFrom(target.member), vacant: false, name: '', next_due_date: sub.billing_type === 'recurring' ? sub.next_renewal_date || '' : '', joined_on: todayYMD() }
        : memberFormFrom(target.member)
      : blankMemberForm(sub, !!target.vacant),
  )
  const [f, setF] = useState<MemberForm>(initial.current)
  const [errors, setErrors] = useState<MemberFormErrors>({})
  const [apiError, setApiError] = useState('')
  const formRef = useRef<HTMLFormElement>(null)
  const curs = useCurrencies()
  const invalidate = useInvalidateMembers()
  const confirm = useConfirm()

  const update = (patch: Partial<MemberForm>) => {
    setF((prev) => ({ ...prev, ...patch }))
    if (Object.keys(patch).some((k) => k in errors)) {
      setErrors((e) => { const c = { ...e }; for (const k of Object.keys(patch)) delete c[k as keyof MemberForm]; return c })
    }
  }

  const save = useMutation({
    mutationFn: () => {
      const body = memberPayload(f)
      return isEdit
        ? api.put<ShareMember>(`/api/members/${target.member.id}`, body)
        : api.post<ShareMember>(`/api/subscriptions/${sub.id}/members`, body)
    },
    onSuccess: (m) => {
      toast.success(m.vacant
        ? (isEdit ? '已保存空位' : `已添加空位（${money(m.amount, m.currency)}${cycleSuffix(m.cycle, m.cycle_count)}）`)
        : filling || !isEdit ? `「${m.name}」已上车，下次缴费 ${shortDate(m.next_due_date)}` : `已保存车友「${m.name}」`)
      invalidate(true)
      onSaved?.(m)
      onClose()
    },
    onError: (e: Error) => { setApiError(e.message); toast.error(e.message) },
  })

  const submit = () => {
    setApiError('')
    const errs = validateMemberForm(f)
    setErrors(errs)
    const first = Object.keys(errs)[0] as keyof MemberForm | undefined
    if (first) {
      toast.error(errs[first]!)
      const el = formRef.current?.querySelector<HTMLElement>(`#mf-${first}`)
      el?.focus()
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      return
    }
    save.mutate()
  }

  const requestClose = async () => {
    if (save.isPending) return
    const dirty = JSON.stringify(f) !== JSON.stringify(initial.current)
    if (dirty && !(await confirm({ title: '放弃未保存的修改？', desc: '关闭后，这次填写的内容不会保存。', confirmText: '放弃修改', danger: true }))) return
    onClose()
  }

  const count = Number(f.cycle_count) || 1
  const amountNum = Number(f.amount || 0)
  const monthly = amountNum > 0 && f.cycle !== 'month' ? round2(monthlyAmount(amountNum, f.cycle, count)) : 0
  const subNext = sub.billing_type === 'recurring' ? sub.next_renewal_date : null
  const nextHint = f.next_due_date
    ? `${shortDate(f.next_due_date)} · ${daysText(f.next_due_date)}${!isEdit && f.next_due_date === subNext ? ' · 默认和母号的下次续费日一致' : ''}`
    : isEdit ? '留空表示还没定缴费日，不会提醒' : subNext ? `留空则用母号的下次续费日（${shortDate(subNext)}）` : '留空表示还没定缴费日，不会提醒'

  return (
    <Dialog
      open
      onOpenChange={(o) => { if (!o) requestClose() }}
      title={filling ? '有人上车' : f.vacant ? (isEdit ? '编辑空位' : '添加空位') : isEdit ? '编辑车友' : '添加车友'}
      desc={
        <span className="flex min-w-0 items-center gap-1.5">
          <SubIcon icon={sub.icon} name={sub.name} size={16} />
          <span className="truncate">母号「{sub.name}」{sub.billing_type === 'recurring' ? ` · ${money(sub.amount, sub.currency)}${cycleSuffix(sub.cycle, sub.cycle_count)}` : ''}</span>
        </span>
      }
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={requestClose}>取消</Button>
          <Button variant="primary" loading={save.isPending} onClick={submit}>{filling ? '上车' : isEdit ? '保存修改' : f.vacant ? '添加空位' : '添加车友'}</Button>
        </>
      }
    >
      <form ref={formRef} onSubmit={(e) => { e.preventDefault(); submit() }} className="space-y-4" noValidate>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={f.vacant ? '名称' : '名字'} required htmlFor="mf-name" error={errors.name}>
            <Input id="mf-name" value={f.name} autoFocus={!isEdit || filling} autoComplete="off" maxLength={64} invalid={!!errors.name}
              onChange={(e) => update({ name: e.target.value })} placeholder={f.vacant ? '空位' : '如 老张、小美'} />
          </Field>
          <Field label="联系方式" htmlFor="mf-contact" error={errors.contact} hint="只有你能看到。「NodeSeek 编号」和「TG @用户名」会变成私信链接，直接粘贴对方的网址也行">
            <Input id="mf-contact" value={f.contact} autoComplete="off" maxLength={200} onChange={(e) => update({ contact: e.target.value })} onBlur={() => { const c = normalizeContact(f.contact); if (c !== f.contact) update({ contact: c }) }} placeholder="如 NodeSeek 12345 · TG @some_name" />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid grid-cols-[minmax(0,1fr)_112px] gap-2">
            <Field label="每期车费" htmlFor="mf-amount" error={errors.amount}
              hint={monthly > 0 ? <span className="num">约 {money(monthly, f.currency)}/月</span> : undefined}>
              <Input id="mf-amount" type="number" inputMode="decimal" step="0.01" min={0} value={f.amount} invalid={!!errors.amount}
                onChange={(e) => update({ amount: e.target.value })} placeholder="0.00" className="num" />
            </Field>
            <Field label="货币" htmlFor="mf-currency" error={errors.currency}>
              <NativeSelect id="mf-currency" value={f.currency} onChange={(e) => update({ currency: e.target.value })}>
                {!(curs.data || []).some((c) => c.code === f.currency) && <option value={f.currency}>{f.currency}</option>}
                {(curs.data || []).map((c) => <option key={c.code} value={c.code}>{c.code} {c.symbol}</option>)}
              </NativeSelect>
            </Field>
          </div>
          <Field label="缴费周期" htmlFor="mf-cycle_count" error={errors.cycle_count} hint={cycleLabel(f.cycle, count)}>
            <div className="flex items-center gap-2">
              <span className="text-[14px] text-muted">每</span>
              <div className="w-[64px] shrink-0">
                <Input id="mf-cycle_count" type="number" min={1} max={120} inputMode="numeric" value={f.cycle_count} invalid={!!errors.cycle_count}
                  onChange={(e) => update({ cycle_count: e.target.value })} className="num" />
              </div>
              <Segmented<Cycle> value={f.cycle} onChange={(v) => update({ cycle: v })} options={CYCLES} className="min-w-0 flex-1" />
            </div>
          </Field>
        </div>

        {f.vacant ? (
          <p className="rounded-[var(--radius-card)] border border-info/25 bg-info-soft px-3 py-2.5 text-[13px] text-info">
            空位没有缴费日，不会提醒，也不算进每月应收；车队卡片上会显示坐满后每月能多收多少。有人上车时点「有人上车」填上名字和缴费日。
          </p>
        ) : (<>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="下次缴费日" htmlFor="mf-next_due_date" error={errors.next_due_date} hint={nextHint}>
            <Input id="mf-next_due_date" type="date" value={f.next_due_date} invalid={!!errors.next_due_date}
              onChange={(e) => update({ next_due_date: e.target.value })} />
          </Field>
          <Field label="上车日期" htmlFor="mf-joined_on" error={errors.joined_on} hint="选填，记录哪天开始合租">
            <Input id="mf-joined_on" type="date" value={f.joined_on} invalid={!!errors.joined_on} onChange={(e) => update({ joined_on: e.target.value })} />
          </Field>
        </div>

        <Field label="提醒我去收" hint={remindHint(f.remind)}>
          <RemindChips value={f.remind} onChange={(v) => update({ remind: v })} />
        </Field>
        </>)}

        <Field label="备注" htmlFor="mf-notes">
          <Textarea id="mf-notes" value={f.notes} rows={2} onChange={(e) => update({ notes: e.target.value })} placeholder="如 用的是哪个席位、怎么付款" />
        </Field>

        <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-surface-2/50 px-3.5">
          {!filling && (
            <SwitchRow
              label="空位"
              desc={f.vacant ? '还没人上车：不提醒、不算进应收' : '打开表示这个车位还没人坐'}
              checked={f.vacant}
              onChange={(v) => update(v
                ? { vacant: true, name: f.name.trim() ? f.name : '空位' }
                : { vacant: false, name: f.name === '空位' ? '' : f.name, next_due_date: f.next_due_date || (sub.billing_type === 'recurring' ? sub.next_renewal_date || '' : '') })}
            />
          )}
          <SwitchRow
            label="在车"
            desc={f.is_active ? '正常提醒，计入每月应收' : '已下车：不再提醒，也不计入应收，收款记录会保留'}
            checked={f.is_active}
            onChange={(v) => update({ is_active: v })}
          />
        </div>

        {!sub.is_active && (
          <p className="flex items-start gap-2 rounded-[var(--radius-card)] border border-soon/30 bg-soon-soft px-3 py-2.5 text-[13px] text-soon">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />母号已停用，停用期间不会发车费提醒。
          </p>
        )}
        {apiError && (
          <div role="alert" className="flex items-start gap-2 rounded-[var(--radius-card)] border border-late/30 bg-late-soft px-3 py-2.5 text-[14px] text-late">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />保存失败：{apiError}
          </div>
        )}
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
    </Dialog>
  )
}
