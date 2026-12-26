// 添加 / 编辑保号卡：国家、运营商、号码、保号方法、费用、每次延长多久、截止日、宽限期、余额、提醒
import { useMutation } from '@tanstack/react-query'
import { AlertTriangle } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { useCategories, useCurrencies } from '@/api/hooks'
import type { Cycle, KeepFrom, Subscription } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/Button'
import { Dialog, useConfirm } from '@/components/ui/Dialog'
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/Field'
import { SwitchRow } from '@/components/ui/Switch'
import { todayYMD } from '@/lib/billing'
import { cn } from '@/lib/cn'
import { shortDate } from '@/lib/format'
import { RemindChips, Segmented } from '@/pages/carpool/parts'
import { CountryPicker, SuggestInput } from '@/pages/subscriptions/inputs'
import {
  blankSimForm, carrierCategoryId, extendLabel, KEEP_ACTIONS, KEEP_FROM_LABEL, keepPreview, SIM_REMIND_DEFAULT, SIM_REMIND_PRESETS,
  simDefaultName, simDueText, simFormFrom, simPayload, validateSimForm, type SimForm, type SimFormErrors,
} from './model'
import { ActionIcon, useInvalidateSims } from './parts'

const CYCLES: { value: Cycle; label: string }[] = [
  { value: 'day', label: '天' }, { value: 'week', label: '周' }, { value: 'month', label: '月' }, { value: 'year', label: '年' },
]

function remindHint(days: number[]) {
  const list = days.length ? days : SIM_REMIND_DEFAULT
  const pos = list.filter((n) => n > 0)
  const parts = [pos.length ? `截止日前 ${pos.join('、')} 天` : '', list.includes(0) ? '当天' : ''].filter(Boolean)
  return `${days.length ? '' : '都不选时按默认：'}${parts.join('和')}提醒；过期后在宽限期内第 1、3、7 天及之后每 7 天再提醒（没填宽限期按 30 天）`
}

export function SimDialog({ sim, sims, onClose, onSaved }: {
  /** 编辑哪张卡；不传是新建 */
  sim?: Subscription | null
  /** 已有的卡，用来给运营商输入框做建议 */
  sims: Subscription[]
  onClose: () => void
  onSaved?: (s: Subscription) => void
}) {
  const isEdit = !!sim
  const { user } = useAuth()
  const initial = useRef<SimForm>(sim ? simFormFrom(sim) : blankSimForm(user?.base_currency || 'CNY'))
  const [f, setF] = useState<SimForm>(initial.current)
  const [errors, setErrors] = useState<SimFormErrors>({})
  const [apiError, setApiError] = useState('')
  const formRef = useRef<HTMLFormElement>(null)
  const curs = useCurrencies()
  const cats = useCategories()
  const invalidate = useInvalidateSims()
  const confirm = useConfirm()
  const today = todayYMD()

  const vendorSuggestions = useMemo(
    () => [...new Set(sims.map((s) => (s.vendor || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh')),
    [sims],
  )

  const update = (patch: Partial<SimForm>) => {
    setF((prev) => {
      const next = { ...prev, ...patch }
      // 填了上次保号日期：按「从操作当天起算」推算截止日（新建时改周期也跟着重算；编辑时只在改这个日期时重算）
      const recompute = 'last_kept' in patch || (!isEdit && next.last_kept && ('cycle' in patch || 'cycle_count' in patch))
      if (recompute && next.last_kept) {
        const count = Number(next.cycle_count)
        if (Number.isInteger(count) && count >= 1) {
          const due = keepPreview({ next_renewal_date: null, cycle: next.cycle, cycle_count: count, billing_anchor_day: null }, 'today', next.last_kept)
          if (due) next.next_renewal_date = due
        }
      }
      return next
    })
    const touched = new Set(Object.keys(patch))
    if ('last_kept' in patch) touched.add('next_renewal_date')
    if ([...touched].some((k) => k in errors)) {
      setErrors((e) => { const c = { ...e }; for (const k of touched) delete c[k as keyof SimForm]; return c })
    }
  }

  const save = useMutation({
    mutationFn: () => {
      const body = simPayload(f, { create: !isEdit, categoryId: carrierCategoryId(cats.data) })
      return isEdit ? api.put<Subscription>(`/api/subscriptions/${sim!.id}`, body) : api.post<Subscription>('/api/subscriptions', body)
    },
    onSuccess: (s) => {
      toast.success(isEdit ? `已保存「${s.name}」` : `已添加「${s.name}」${s.next_renewal_date ? `，截止日 ${shortDate(s.next_renewal_date)}` : ''}`)
      invalidate()
      onSaved?.(s)
      onClose()
    },
    onError: (e: Error) => { setApiError(e.message); toast.error(e.message) },
  })

  const submit = () => {
    setApiError('')
    const errs = validateSimForm(f)
    setErrors(errs)
    const first = Object.keys(errs)[0] as keyof SimForm | undefined
    if (first) {
      toast.error(errs[first]!)
      const el = formRef.current?.querySelector<HTMLElement>(`#sim-${first}`)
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

  const action = KEEP_ACTIONS.find((a) => a.value === f.keep_action) || KEEP_ACTIONS[0]
  const forever = f.keep_action === 'none'
  const count = Number(f.cycle_count) || 1
  const fromOptions: { value: KeepFrom; label: string }[] = [
    { value: 'today', label: KEEP_FROM_LABEL.today }, { value: 'due', label: KEEP_FROM_LABEL.due },
  ]
  const dueHint = f.next_renewal_date
    ? simDueText({ is_active: true, keep_action: f.keep_action, next_renewal_date: f.next_renewal_date, grace_days: f.grace_days.trim() === '' ? null : Number(f.grace_days) }, today)
    : '在这天之前要做一次保号操作'

  return (
    <Dialog
      open
      onOpenChange={(o) => { if (!o) requestClose() }}
      title={isEdit ? '编辑保号卡' : '添加保号卡'}
      desc="记下这张卡怎么保号、每次延长多久，到期前提醒你"
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={requestClose}>取消</Button>
          <Button variant="primary" loading={save.isPending} onClick={submit}>{isEdit ? '保存修改' : '添加'}</Button>
        </>
      }
    >
      <form ref={formRef} onSubmit={(e) => { e.preventDefault(); submit() }} className="space-y-4" noValidate>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="国家/地区" htmlFor="sim-country" hint="列表里没有的选「其它」自己填">
            <CountryPicker id="sim-country" value={f.country} onChange={(v) => update({ country: v })} />
          </Field>
          <Field label="运营商" htmlFor="sim-vendor" error={errors.vendor}>
            <SuggestInput id="sim-vendor" value={f.vendor} onChange={(v) => update({ vendor: v })} suggestions={vendorSuggestions}
              label="填过的运营商" placeholder="如 giffgaff、3HK、povo" maxLength={128} />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="名称" htmlFor="sim-name" error={errors.name} hint={f.name.trim() ? undefined : simDefaultName(f) ? `留空就叫「${simDefaultName(f)}」` : '留空则用国家 + 运营商'}>
            <Input id="sim-name" value={f.name} maxLength={128} autoComplete="off" invalid={!!errors.name}
              onChange={(e) => update({ name: e.target.value })} placeholder={simDefaultName(f) || '如 英国 giffgaff 主号'} />
          </Field>
          <Field label="号码" htmlFor="sim-phone_number" error={errors.phone_number} hint="选填，列表里可以一键复制">
            <Input id="sim-phone_number" value={f.phone_number} maxLength={32} autoComplete="off" inputMode="tel" invalid={!!errors.phone_number}
              onChange={(e) => update({ phone_number: e.target.value })} placeholder="如 +44 7700 900123" className="num" />
          </Field>
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-2 text-[14px] font-medium text-soft">怎么保号</legend>
          <div role="radiogroup" aria-label="保号方式" className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
            {KEEP_ACTIONS.map((a) => {
              const on = f.keep_action === a.value
              return (
                <button
                  key={a.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => update({ keep_action: a.value })}
                  className={cn(
                    'flex h-10 items-center justify-center gap-1.5 rounded-[var(--radius-ctl)] border text-[14px] transition-colors',
                    on ? 'border-accent bg-accent-soft text-fg' : 'border-line bg-surface-2 text-muted hover:border-line-strong hover:text-fg',
                  )}
                >
                  <ActionIcon action={a.value} className={cn('size-4', on ? 'text-accent-strong' : '')} />
                  {a.label}
                </button>
              )
            })}
          </div>
          {forever ? <p className="text-[14px] text-muted">这个号码一直有效，不用填截止日，也不会提醒。</p> : <Input id="sim-keep_detail" aria-label="具体怎么做" value={f.keep_detail} maxLength={255} invalid={!!errors.keep_detail}
            onChange={(e) => update({ keep_detail: e.target.value })} placeholder={`具体怎么做（选填）：${action.placeholder.replace(/^如 /, '')}`} />}
          {errors.keep_detail && <p className="text-[13px] text-late">{errors.keep_detail}</p>}
        </fieldset>

        {!forever && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid grid-cols-[minmax(0,1fr)_112px] gap-2">
                <Field label="每次费用" htmlFor="sim-amount" error={errors.amount} hint="发短信这类几乎免费的填 0 或留空">
                  <Input id="sim-amount" type="number" inputMode="decimal" step="0.01" min={0} value={f.amount} invalid={!!errors.amount}
                    onChange={(e) => update({ amount: e.target.value })} placeholder="0.00" className="num" />
                </Field>
                <Field label="货币" htmlFor="sim-currency">
                  <NativeSelect id="sim-currency" value={f.currency} onChange={(e) => update({ currency: e.target.value })}>
                    {!(curs.data || []).some((c) => c.code === f.currency) && <option value={f.currency}>{f.currency}</option>}
                    {(curs.data || []).map((c) => <option key={c.code} value={c.code}>{c.code} {c.symbol}</option>)}
                  </NativeSelect>
                </Field>
              </div>
              <Field label="每保一次延长" htmlFor="sim-cycle_count" error={errors.cycle_count} hint={`保号后有效期延长 ${extendLabel(f.cycle, count)}`}>
                <div className="flex items-center gap-2">
                  <div className="w-[72px] shrink-0">
                    <Input id="sim-cycle_count" type="number" min={1} max={3650} inputMode="numeric" value={f.cycle_count} invalid={!!errors.cycle_count}
                      onChange={(e) => update({ cycle_count: e.target.value })} className="num" />
                  </div>
                  <Segmented<Cycle> value={f.cycle} onChange={(v) => update({ cycle: v })} options={CYCLES} className="min-w-0 flex-1" />
                </div>
              </Field>
            </div>

            <div className="rounded-[var(--radius-card)] border border-line bg-surface-2/50 px-3.5">
              <SwitchRow
                label="自动扣费"
                desc={f.auto ? '到期自动记一次保号并顺延，不用你手动标记' : '要自己操作：过期后会提醒，直到你标记已保号'}
                checked={f.auto}
                onChange={(v) => update(v ? { auto: v, keep_from: 'due' } : { auto: v })}
              />
            </div>

            <Field label="延长从哪天算" hint={f.keep_from === 'today'
              ? '大多数卡是这样：保号那天起再给一段有效期，提前保号会浪费剩余天数'
              : '在原截止日上往后加，提前保号不浪费天数（像买会员）'}>
              <Segmented<KeepFrom> value={f.keep_from} onChange={(v) => update({ keep_from: v })} options={fromOptions} className="w-full sm:w-auto" />
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="上次保号日期" htmlFor="sim-last_kept" hint={isEdit ? '改这里会重新推算截止日' : '选填，填了自动推算截止日'}>
                <Input id="sim-last_kept" type="date" value={f.last_kept} max={today} onChange={(e) => update({ last_kept: e.target.value })} />
              </Field>
              <Field label="截止日" required htmlFor="sim-next_renewal_date" error={errors.next_renewal_date} hint={dueHint}>
                <Input id="sim-next_renewal_date" type="date" value={f.next_renewal_date} invalid={!!errors.next_renewal_date}
                  onChange={(e) => update({ next_renewal_date: e.target.value })} />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="宽限期（天）" htmlFor="sim-grace_days" error={errors.grace_days} hint="过期后多少天号码会被回收，选填">
                <Input id="sim-grace_days" type="number" min={0} max={3650} inputMode="numeric" value={f.grace_days} invalid={!!errors.grace_days}
                  onChange={(e) => update({ grace_days: e.target.value })} placeholder="如 30" className="num" />
              </Field>
              <Field label={`余额（${f.currency}）`} htmlFor="sim-balance" error={errors.balance} hint="选填，保号时可以顺手更新">
                <Input id="sim-balance" type="number" inputMode="decimal" step="0.01" value={f.balance} invalid={!!errors.balance}
                  onChange={(e) => update({ balance: e.target.value })} placeholder="0.00" className="num" />
              </Field>
            </div>

            <Field label="提前提醒" hint={remindHint(f.remind)}>
              <RemindChips value={f.remind} onChange={(v) => update({ remind: v })} presets={SIM_REMIND_PRESETS} />
            </Field>
          </>
        )}

        <Field label="备注" htmlFor="sim-notes">
          <Textarea id="sim-notes" value={f.notes} rows={2} onChange={(e) => update({ notes: e.target.value })} placeholder="如 卡在哪台手机上、APN、怎么查余额" />
        </Field>

        <div className="rounded-[var(--radius-card)] border border-line bg-surface-2/50 px-3.5">
          <SwitchRow
            label="在用"
            desc={f.is_active ? '正常提醒' : '已停用：不再提醒，也不计入保号花费'}
            checked={f.is_active}
            onChange={(v) => update({ is_active: v })}
          />
        </div>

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
