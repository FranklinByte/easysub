// 新建 / 编辑订阅
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle, Bell, CalendarRange, ChevronDown, CreditCard, Info, Server, SlidersHorizontal, Smartphone, Trash2, WandSparkles,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { qk, useBundles, useCategories, useCurrencies, useInvalidateSubscriptionData, usePaymentMethods, useSubscriptions } from '@/api/hooks'
import type { Bundle, Cycle, Subscription } from '@/api/types'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { Dialog, useConfirm } from '@/components/ui/Dialog'
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/Field'
import { SwitchRow } from '@/components/ui/Switch'
import { cn } from '@/lib/cn'
import { cycleLabel, daysText, displayName, money, monthlyAmount, shortDate } from '@/lib/format'
import { autoNext, toPayload, validate, type FormErrors, type FormState } from './formModel'
import { IconPicker } from './IconPicker'
import { categoryForLibrary, guessIcon, suggest, useIconLibrary, type LibraryItem } from './iconLibrary'
import { CountryPicker, DangerTextButton, isInOpenPopup, RemindChips, Section, Segmented, SuggestInput, TagInput } from './inputs'
import { isManualCategory, isVpsCategory, vendorOptions } from './model'

export type FormTarget =
  | { mode: 'create'; initial: FormState; /** 复制时为 true：不再自动改写下次续费日 */ fixedNext?: boolean; title?: string }
  | { mode: 'edit'; sub: Subscription; initial: FormState }

const NEW_BUNDLE = '__new__'

const CYCLES: { value: Cycle; label: string }[] = [
  { value: 'day', label: '天' }, { value: 'week', label: '周' }, { value: 'month', label: '月' }, { value: 'year', label: '年' },
]

export function SubscriptionForm({ target, onClose, onDelete }: {
  target: FormTarget
  onClose: () => void
  onDelete?: (s: Subscription) => void
}) {
  const isEdit = target.mode === 'edit'
  const [f, setF] = useState<FormState>(target.initial)
  const [errors, setErrors] = useState<FormErrors>({})
  const [nextTouched, setNextTouched] = useState(isEdit || (target.mode === 'create' && !!target.fixedNext))
  const [iconOpen, setIconOpen] = useState(false)
  const [suggestOpen, setSuggestOpen] = useState(false)
  const [bundleDraft, setBundleDraft] = useState<string | null>(null)
  // 服务器信息 / 付款卡：填了内容或对应分类时才展开，平时收起让表单更清爽
  const [serverOpen, setServerOpen] = useState(() => hasServerInfo(target.initial))
  const [cardOpen, setCardOpen] = useState(() => !!(target.initial.card_last4.trim() || target.initial.card_expiry.trim()))
  const [apiError, setApiError] = useState('')
  const snapshot = useRef(JSON.stringify(target.initial))
  const bodyRef = useRef<HTMLFormElement>(null)

  const cats = useCategories()
  const pays = usePaymentMethods()
  const curs = useCurrencies()
  const bundles = useBundles()
  const subs = useSubscriptions()
  const lib = useIconLibrary()
  const qc = useQueryClient()
  const invalidate = useInvalidateSubscriptionData()
  const confirm = useConfirm()

  const category = cats.data?.find((c) => c.id === f.category_id)
  const vpsLike = isVpsCategory(category)
  const serverFilled = hasServerInfo(f)
  const showServer = !f.billing_type || f.billing_type !== 'collect' ? (serverOpen || vpsLike || serverFilled) : false
  const cardFilled = !!(f.card_last4.trim() || f.card_expiry.trim())
  const showCard = cardOpen || cardFilled
  const vendorSuggestions = useMemo(() => vendorOptions(subs.data || []).map((o) => o.label), [subs.data])
  const recurring = f.billing_type === 'recurring'
  const collect = f.billing_type === 'collect'
  const suggestions = useMemo(() => (suggestOpen ? suggest(lib.data || [], f.name) : []), [suggestOpen, lib.data, f.name])
  /** 新建且没选图标时，按名称猜的图标（保存时后端会用同样的规则补上） */
  const autoIcon = useMemo(() => (!isEdit && !f.icon ? guessIcon(lib.data || [], f.name) : null), [isEdit, f.icon, lib.data, f.name])

  /** 更新字段；新建时开始日期/周期变了会自动重算下次续费日（用户手动改过就不再动） */
  const autoTouched = useRef(false)
  const update = (patch: Partial<FormState>) => {
    setF((prev) => {
      const next = { ...prev, ...patch }
      if (!nextTouched && next.billing_type === 'recurring' &&
        ('start_date' in patch || 'cycle' in patch || 'cycle_count' in patch || 'billing_type' in patch)) {
        next.next_renewal_date = autoNext(next.start_date, next.cycle, Number(next.cycle_count) || 1)
      }
      // 服务器、域名、运营商多半要自己续：新建时按分类预设，用户点过开关就不再动
      if ('auto_renew' in patch) autoTouched.current = true
      else if (!isEdit && !autoTouched.current && 'category_id' in patch) next.auto_renew = !isManualCategory(cats.data?.find((c) => c.id === next.category_id))
      return next
    })
    if (SERVER_KEYS.some((k) => k in patch)) setServerOpen(true)
    if (Object.keys(patch).some((k) => k in errors)) {
      setErrors((e) => { const c = { ...e }; for (const k of Object.keys(patch)) delete c[k as keyof FormState]; return c })
    }
  }

  const pickService = (it: LibraryItem) => {
    const patch: Partial<FormState> = { name: it.name, icon: it.icon }
    if (!f.url) patch.url = it.website
    const cid = categoryForLibrary(it.category, cats.data || [])
    if (cid && !f.category_id) patch.category_id = cid
    update(patch)
    setSuggestOpen(false)
  }

  const save = useMutation({
    mutationFn: async () => {
      let bundleId = f.bundle_id
      if (bundleDraft !== null) {
        const name = bundleDraft.trim()
        if (name) {
          const b = await api.post<Bundle>('/api/bundles', { name })
          qc.setQueryData<Bundle[]>(qk.bundles, (old) => [...(old || []), b])
          qc.invalidateQueries({ queryKey: qk.bundles })
          bundleId = b.id
        } else bundleId = null
        // 组合已建好：即使下面保存订阅失败，重试时也不会再建一个同名组合
        setBundleDraft(null)
        setF((prev) => ({ ...prev, bundle_id: bundleId }))
      }
      const payload = toPayload({ ...f, bundle_id: bundleId }, isEdit ? 'edit' : 'create')
      return isEdit
        ? api.put<Subscription>(`/api/subscriptions/${target.sub.id}`, payload)
        : api.post<Subscription>('/api/subscriptions', payload)
    },
    onSuccess: (s) => {
      toast.success(isEdit ? `已保存「${s.name}」` : `已添加「${s.name}」`)
      invalidate()
      onClose()
    },
    onError: (e: Error) => {
      setApiError(e.message)
      toast.error(e.message)
    },
  })

  const submit = () => {
    setApiError('')
    const errs = validate(f)
    setErrors(errs)
    const first = Object.keys(errs)[0]
    if (first) {
      toast.error(errs[first as keyof FormState]!)
      const el = bodyRef.current?.querySelector<HTMLElement>(`#sf-${first}`)
      el?.focus()
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      return
    }
    save.mutate()
  }

  const requestClose = async () => {
    if (save.isPending) return
    const dirty = JSON.stringify(f) !== snapshot.current || bundleDraft !== null
    if (dirty && !(await confirm({ title: '放弃未保存的修改？', desc: '关闭后，这次填写的内容不会保存。', confirmText: '放弃修改', danger: true }))) return
    onClose()
  }

  const amountNum = Number(f.amount || 0)
  const monthly = recurring && amountNum > 0 ? monthlyAmount(amountNum, f.cycle, Number(f.cycle_count) || 1) : 0
  const title = isEdit ? '编辑订阅' : target.title || '添加订阅'

  return (
    <Dialog
      open
      onOpenChange={(o) => { if (!o) requestClose() }}
      onEscapeKeyDown={(e) => {
        // 先收起下拉建议 / 国家列表，再按一次 Esc 才关闭弹窗
        if (suggestions.length) { e.preventDefault(); setSuggestOpen(false) } else if (isInOpenPopup(e.target)) e.preventDefault()
      }}
      title={title}
      desc={isEdit ? `创建于 ${shortDate(target.sub.created_at.slice(0, 10))}${target.sub.last_renewed_at ? ` · 上次续费 ${shortDate(target.sub.last_renewed_at)}` : ''}` : '带 * 的为必填，其余可以以后再补'}
      size="lg"
      footer={
        <>
          {isEdit && onDelete && (
            <DangerTextButton className="mr-auto" icon={<Trash2 />} onClick={() => onDelete(target.sub)}>删除</DangerTextButton>
          )}
          <Button variant="ghost" onClick={requestClose}>取消</Button>
          <Button variant="primary" loading={save.isPending} onClick={submit}>{isEdit ? '保存修改' : '添加订阅'}</Button>
        </>
      }
    >
      <form ref={bodyRef} onSubmit={(e) => { e.preventDefault(); submit() }} className="space-y-5" noValidate>
        {target.mode === 'edit' && target.sub.keep_action && (
          <Link to={`/sims?sim=${target.sub.id}`} className="flex items-center gap-2 rounded-[var(--radius-card)] border border-info/30 bg-info-soft px-3 py-2.5 text-[13px] text-info hover:border-info/50">
            <Smartphone className="size-4 shrink-0" />
            <span>这是一张保号卡：号码、保号方法、宽限期和余额在「保号」页编辑，点这里过去</span>
          </Link>
        )}
        {/* ---------- 基本信息 ---------- */}
        <Section icon={<Info />} title="基本信息">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => setIconOpen((v) => !v)}
              aria-expanded={iconOpen}
              aria-label="更换图标"
              className={cn('group relative mt-[26px] shrink-0 rounded-[16px] ring-offset-2 ring-offset-surface transition', iconOpen ? 'ring-2 ring-accent' : 'hover:ring-2 hover:ring-line-strong')}
            >
              <SubIcon icon={f.icon || autoIcon?.icon} name={f.name || '?'} size={56} />
              <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full border border-line bg-surface-3 text-soft">
                <ChevronDown className={cn('size-3 transition-transform', iconOpen && 'rotate-180')} />
              </span>
            </button>
            <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[1.5fr_1fr]">
              <Field label="名称" required error={errors.name} htmlFor="sf-name" className="relative">
                <Input
                  id="sf-name"
                  value={f.name}
                  invalid={!!errors.name}
                  autoComplete="off"
                  placeholder="如 Netflix、搬瓦工 CN2 GIA"
                  onChange={(e) => { update({ name: e.target.value }); setSuggestOpen(true) }}
                  onBlur={() => setTimeout(() => setSuggestOpen(false), 150)}
                  onKeyDown={(e) => { if (e.key === 'Escape' && suggestions.length) { e.stopPropagation(); setSuggestOpen(false) } }}
                />
                {suggestions.length > 0 && (
                  <div className="absolute top-full right-0 left-0 z-20 mt-1 rounded-[var(--radius-card)] border border-line bg-surface-2 p-1 shadow-[var(--shadow-pop)]" role="listbox" aria-label="常用服务">
                    <div className="px-2 pt-1 pb-1.5 text-[12px] text-faint">常用服务 · 点选自动填入图标和官网</div>
                    {suggestions.map((s) => (
                      <button
                        key={s.slug}
                        type="button"
                        role="option"
                        aria-selected={false}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => pickService(s)}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[14px] text-fg hover:bg-surface-3"
                      >
                        <span className="grid size-6 place-items-center overflow-hidden rounded-md bg-white/90"><img src={s.icon} alt="" className="size-4 object-contain" /></span>
                        <span className="min-w-0 flex-1 truncate">{s.name}</span>
                        <span className="truncate text-[12px] text-faint">{displayName(s.category_label)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </Field>
              <Field label="套餐" htmlFor="sf-plan">
                <Input id="sf-plan" value={f.plan} onChange={(e) => update({ plan: e.target.value })} placeholder="如 高级版 / 2C4G" />
              </Field>
            </div>
          </div>

          {iconOpen && <IconPicker value={f.icon} name={f.name} onChange={(icon) => update({ icon })} onPickService={pickService} />}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="分类" htmlFor="sf-category_id">
              <NativeSelect id="sf-category_id" value={f.category_id ?? ''} onChange={(e) => update({ category_id: e.target.value ? Number(e.target.value) : null })}>
                <option value="">未分类</option>
                {(cats.data || []).map((c) => <option key={c.id} value={c.id}>{c.icon ? `${c.icon} ` : ''}{displayName(c.name)}</option>)}
              </NativeSelect>
            </Field>
            <Field label="付款方式" htmlFor="sf-payment_method_id">
              <NativeSelect id="sf-payment_method_id" value={f.payment_method_id ?? ''} onChange={(e) => update({ payment_method_id: e.target.value ? Number(e.target.value) : null })}>
                <option value="">未设置</option>
                {(pays.data || []).map((p) => <option key={p.id} value={p.id}>{p.icon ? `${p.icon} ` : ''}{displayName(p.name)}</option>)}
              </NativeSelect>
            </Field>
            <Field label="组合" htmlFor="sf-bundle_id" hint={bundleDraft === null ? '归为一个组合的几项，盈亏合在一起算，如拼车用的几台服务器' : '保存时会同时创建这个组合'}>
              {bundleDraft === null ? (
                <NativeSelect id="sf-bundle_id" value={f.bundle_id ?? ''} onChange={(e) => {
                  if (e.target.value === NEW_BUNDLE) { setBundleDraft(''); return }
                  update({ bundle_id: e.target.value ? Number(e.target.value) : null })
                }}>
                  <option value="">不加入组合</option>
                  {(bundles.data || []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  <option value={NEW_BUNDLE}>＋ 新建组合…</option>
                </NativeSelect>
              ) : (
                <div className="flex gap-2">
                  <Input id="sf-bundle_id" autoFocus value={bundleDraft} onChange={(e) => setBundleDraft(e.target.value)} placeholder="新组合名称" className="min-w-0 flex-1" />
                  <Button variant="ghost" onClick={() => setBundleDraft(null)}>取消</Button>
                </div>
              )}
            </Field>
            <Field label="官网 / 管理后台" htmlFor="sf-url">
              <Input id="sf-url" value={f.url} onChange={(e) => update({ url: e.target.value })} placeholder="https://…" inputMode="url" />
            </Field>
          </div>
        </Section>

        {/* ---------- 计费 ---------- */}
        <Section icon={<CalendarRange />} title="计费"
          action={monthly > 0 && f.cycle !== 'month' ? <span className="num text-[13px] text-faint">约 {money(Math.round(monthly * 100) / 100, f.currency)}/月</span> : undefined}>
          <Segmented
            value={f.billing_type}
            onChange={(v) => update({ billing_type: v })}
            className="w-full sm:w-[26rem]"
            options={[{ value: 'recurring', label: '周期订阅' }, { value: 'one_time', label: '一次性买断' }, { value: 'collect', label: '只收款' }]}
          />
          {collect && <p className="text-[14px] text-pretty text-muted">这个项目自己不用付钱，只向别人收，比如帮朋友代付的上网费。收谁、收多少、哪天收，保存后到「车队」里添加。</p>}
          {!collect && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-2">
              <Field label="金额" error={errors.amount} htmlFor="sf-amount">
                <Input id="sf-amount" type="number" inputMode="decimal" step="0.01" min={0} value={f.amount} invalid={!!errors.amount}
                  onChange={(e) => update({ amount: e.target.value })} placeholder="0.00" className="num" />
              </Field>
              <Field label="货币" htmlFor="sf-currency" error={errors.currency}>
                <NativeSelect id="sf-currency" value={f.currency} onChange={(e) => update({ currency: e.target.value })}>
                  {!(curs.data || []).some((c) => c.code === f.currency) && <option value={f.currency}>{f.currency}</option>}
                  {(curs.data || []).map((c) => <option key={c.code} value={c.code}>{c.code} {c.symbol}</option>)}
                </NativeSelect>
              </Field>
            </div>
            {recurring ? (
              <Field label="续费周期" error={errors.cycle_count} htmlFor="sf-cycle_count" hint={cycleLabel(f.cycle, Number(f.cycle_count) || 1)}>
                <div className="flex items-center gap-2">
                  <span className="text-[14px] text-muted">每</span>
                  <div className="w-[72px] shrink-0">
                    <Input id="sf-cycle_count" type="number" min={1} max={999} inputMode="numeric" value={f.cycle_count} invalid={!!errors.cycle_count}
                      onChange={(e) => update({ cycle_count: e.target.value })} className="num" />
                  </div>
                  <Segmented<Cycle> value={f.cycle} onChange={(v) => update({ cycle: v })} options={CYCLES} className="min-w-0 flex-1" />
                </div>
              </Field>
            ) : null}
          </div>
          )}
          {/* 日期按时间先后：订阅时间 → 开始日期 → 下次续费 */}
          <div className={cn('grid gap-3 sm:grid-cols-2', recurring && 'md:grid-cols-3')}>
            <Field label="订阅时间" htmlFor="sf-subscribed_on" error={errors.subscribed_on} hint="你开通/订阅的日期，续费不会改动它">
              <Input id="sf-subscribed_on" type="date" value={f.subscribed_on} invalid={!!errors.subscribed_on} onChange={(e) => update({ subscribed_on: e.target.value })} />
            </Field>
            <Field label={recurring || collect ? '开始日期' : '购买日期'} required error={errors.start_date} htmlFor="sf-start_date">
              <Input id="sf-start_date" type="date" value={f.start_date} invalid={!!errors.start_date} onChange={(e) => update({ start_date: e.target.value })} />
            </Field>
            {recurring && (
              <Field
                label="下次续费日期"
                htmlFor="sf-next_renewal_date"
                error={errors.next_renewal_date}
                hint={f.next_renewal_date ? `${shortDate(f.next_renewal_date)} · ${daysText(f.next_renewal_date)}${!nextTouched ? ' · 随开始日期自动推算' : ''}` : '留空则按开始日期自动推算'}
              >
                <div className="flex gap-2">
                  <Input id="sf-next_renewal_date" type="date" value={f.next_renewal_date} invalid={!!errors.next_renewal_date}
                    onChange={(e) => { setNextTouched(true); update({ next_renewal_date: e.target.value }) }} className="min-w-0 flex-1" />
                  <Button
                    variant="secondary"
                    size="icon"
                    aria-label="按开始日期自动计算"
                    title="按开始日期和周期自动计算"
                    onClick={() => {
                      const n = autoNext(f.start_date, f.cycle, Number(f.cycle_count) || 1)
                      if (n) { update({ next_renewal_date: n }); toast.success(`下次续费：${shortDate(n)}（${daysText(n)}）`) }
                      else toast.error('请先填写有效的开始日期')
                    }}
                  >
                    <WandSparkles className="size-4" />
                  </Button>
                </div>
              </Field>
            )}
          </div>
          <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-surface-2/50 px-3.5">
            {recurring && (
              <SwitchRow label="自动扣款" desc={f.auto_renew ? '到期后自动记一笔付款，续费日顺延到下一期' : '要自己手动续费：过期后会一直提醒，直到你标记已付'} checked={f.auto_renew} onChange={(v) => update({ auto_renew: v })} />
            )}
            <SwitchRow label="启用" desc="停用后不再提醒，也不计入支出统计" checked={f.is_active} onChange={(v) => update({ is_active: v })} />
            <SwitchRow label="在日历中显示" checked={f.show_in_calendar} onChange={(v) => update({ show_in_calendar: v })} />
          </div>
        </Section>

        {/* ---------- 服务器信息（原 VPS 信息） ---------- */}
        {!collect && (showServer ? (
          <Section icon={<Server />} title="服务器信息" desc="选填，IP 在列表里可一键复制"
            action={!vpsLike && !serverFilled ? <Button variant="ghost" size="sm" onClick={() => setServerOpen(false)}>收起</Button> : undefined}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="商家" htmlFor="sf-vendor" hint={vendorSuggestions.length ? '可从填过的商家里选，也可以输入新的' : '卖家 / 服务商'}>
                <SuggestInput id="sf-vendor" value={f.vendor} onChange={(v) => update({ vendor: v })} suggestions={vendorSuggestions}
                  label="填过的商家" placeholder="如 搬瓦工、Vultr、Hetzner" maxLength={128} />
              </Field>
              <Field label="国家/地区" htmlFor="sf-country" hint="服务器所在地，列表里没有的选「其它」">
                <CountryPicker id="sf-country" value={f.country} onChange={(v) => update({ country: v })} />
              </Field>
              <Field label="IPv4" htmlFor="sf-ipv4" error={errors.ipv4}>
                <Input id="sf-ipv4" value={f.ipv4} onChange={(e) => update({ ipv4: e.target.value })} placeholder="203.0.113.10" className="font-mono text-[14px]" autoComplete="off" spellCheck={false} />
              </Field>
              <Field label="IPv6" htmlFor="sf-ipv6" error={errors.ipv6}>
                <Input id="sf-ipv6" value={f.ipv6} onChange={(e) => update({ ipv6: e.target.value })} placeholder="2001:db8::1" className="font-mono text-[14px]" autoComplete="off" spellCheck={false} />
              </Field>
            </div>
          </Section>
        ) : (
          <button type="button" aria-expanded={false} onClick={() => setServerOpen(true)} className="group flex w-full min-w-0 items-center gap-2 border-t border-line pt-4 text-left">
            <span className="grid size-6 shrink-0 place-items-center rounded-md bg-surface-3 text-soft [&>svg]:size-3.5"><Server /></span>
            <span className="shrink-0 text-[14px] font-semibold text-fg">服务器信息</span>
            <span className="min-w-0 truncate text-[13px] text-faint">商家、国家/地区、IP，选填</span>
            <ChevronDown className="ml-auto size-4 shrink-0 text-muted transition-colors group-hover:text-fg" />
          </button>
        ))}

        {/* ---------- 提醒 ---------- */}
        {!collect && (
          <Section icon={<Bell />} title="提醒">
            {recurring && (
              <Field label="到期前提醒" hint={remindHint(f.remind_days)}>
                <RemindChips value={f.remind_days} onChange={(v) => update({ remind_days: v })} />
              </Field>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="试用结束日" htmlFor="sf-trial_end" error={errors.trial_end} hint="试用期结束前会单独提醒">
                <Input id="sf-trial_end" type="date" value={f.trial_end} onChange={(e) => update({ trial_end: e.target.value })} />
              </Field>
              <Field label="取消截止日" htmlFor="sf-cancel_by" error={errors.cancel_by} hint="想退订的话，这天之前要取消">
                <Input id="sf-cancel_by" type="date" value={f.cancel_by} onChange={(e) => update({ cancel_by: e.target.value })} />
              </Field>
            </div>
          </Section>
        )}

        {/* ---------- 付款卡 ---------- */}
        {!collect && (showCard ? (
          <Section icon={<CreditCard />} title="付款卡" desc="只记尾号，用来提醒卡片到期"
            action={!cardFilled ? <Button variant="ghost" size="sm" onClick={() => setCardOpen(false)}>收起</Button> : undefined}>
            <div className="grid grid-cols-2 gap-3">
              <Field label="卡尾号" htmlFor="sf-card_last4" error={errors.card_last4}>
                <Input id="sf-card_last4" value={f.card_last4} maxLength={4} inputMode="numeric" placeholder="4242" className="num"
                  onChange={(e) => update({ card_last4: e.target.value.replace(/\D/g, '').slice(0, 4) })} autoComplete="off" />
              </Field>
              <Field label="卡有效期" htmlFor="sf-card_expiry" error={errors.card_expiry}>
                <Input id="sf-card_expiry" value={f.card_expiry} maxLength={7} placeholder="MM/YY" className="num" autoComplete="off"
                  onChange={(e) => {
                    let v = e.target.value.replace(/[^\d/]/g, '')
                    if (/^\d{3,}$/.test(v)) v = `${v.slice(0, 2)}/${v.slice(2)}`
                    update({ card_expiry: v.slice(0, 7) })
                  }} />
              </Field>
            </div>
          </Section>
        ) : (
          <button type="button" aria-expanded={false} onClick={() => setCardOpen(true)} className="group flex w-full min-w-0 items-center gap-2 border-t border-line pt-4 text-left">
            <span className="grid size-6 shrink-0 place-items-center rounded-md bg-surface-3 text-soft [&>svg]:size-3.5"><CreditCard /></span>
            <span className="shrink-0 text-[14px] font-semibold text-fg">付款卡</span>
            <span className="min-w-0 truncate text-[13px] text-faint">尾号与有效期，用于提醒换卡，选填</span>
            <ChevronDown className="ml-auto size-4 shrink-0 text-muted transition-colors group-hover:text-fg" />
          </button>
        ))}

        {/* ---------- 其它 ---------- */}
        <Section icon={<SlidersHorizontal />} title="其它">
          <Field label="家庭成员" htmlFor="sf-family_members" hint="一起用这项订阅的人，回车添加">
            <TagInput id="sf-family_members" value={f.family_members} onChange={(v) => update({ family_members: v })} placeholder="如 老婆、爸妈" />
          </Field>
          <Field label="个性化备注" htmlFor="sf-remark" hint="显示在列表里，如「家庭主力机」「香港 CN2」">
            <Input id="sf-remark" value={f.remark} onChange={(e) => update({ remark: e.target.value })} maxLength={120} />
          </Field>
          <Field label="备注" htmlFor="sf-notes">
            <Textarea id="sf-notes" value={f.notes} onChange={(e) => update({ notes: e.target.value })} rows={3} placeholder="账号、配置、优惠码……只有你自己能看到" />
          </Field>
        </Section>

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

const SERVER_KEYS = ['vendor', 'country', 'ipv4', 'ipv6'] as const

function hasServerInfo(f: FormState) {
  return SERVER_KEYS.some((k) => !!f[k].trim())
}

function remindHint(days: number[]) {
  if (!days.length) return '一个都不选时按到期前 7、3、1 天提醒'
  const pos = days.filter((n) => n > 0)
  const parts = [pos.length ? `到期前 ${pos.join('、')} 天` : '', days.includes(0) ? '到期当天' : ''].filter(Boolean)
  return `会在${parts.join('和')}提醒（需在「通知」页开启通知渠道）`
}
