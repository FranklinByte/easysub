// 新建/编辑订阅表单的状态、校验和提交数据整理
import type { BillingType, Cycle, Subscription, SubscriptionInput } from '@/api/types'
import { addCycle, initialAnchor, parseYMD, todayYMD } from '@/lib/billing'
import { normalizeCountry } from './model'

export interface FormState {
  name: string
  plan: string
  icon: string
  url: string
  category_id: number | null
  payment_method_id: number | null
  bundle_id: number | null
  amount: string
  currency: string
  billing_type: BillingType
  cycle: Cycle
  cycle_count: string
  start_date: string
  next_renewal_date: string
  /** 订阅时间（手动填写，续费不改） */
  subscribed_on: string
  auto_renew: boolean
  is_active: boolean
  show_in_calendar: boolean
  remind_days: number[]
  trial_end: string
  cancel_by: string
  vendor: string
  /** 两位代码或自填文字，空串 = 未填 */
  country: string
  ipv4: string
  ipv6: string
  card_last4: string
  card_expiry: string
  family_members: string[]
  notes: string
  remark: string
}

export const DEFAULT_REMIND = [7, 3, 1, 0]
export const REMIND_PRESETS = [30, 14, 7, 5, 3, 2, 1, 0]

export function parseRemind(raw: string | null | undefined): number[] {
  const out = new Set<number>()
  for (const part of (raw || '').split(',')) {
    const t = part.trim()
    if (/^\d+$/.test(t)) out.add(Number(t))
  }
  return [...out].sort((a, b) => b - a)
}

export function remindLabel(n: number) {
  return n === 0 ? '当天' : `${n} 天`
}

export function blankForm(currency: string): FormState {
  const start = todayYMD()
  return {
    name: '', plan: '', icon: '', url: '',
    category_id: null, payment_method_id: null, bundle_id: null,
    amount: '', currency,
    billing_type: 'recurring', cycle: 'month', cycle_count: '1',
    start_date: start, next_renewal_date: autoNext(start, 'month', 1), subscribed_on: '',
    auto_renew: true, is_active: true, show_in_calendar: true,
    remind_days: [...DEFAULT_REMIND],
    trial_end: '', cancel_by: '',
    vendor: '', country: '', ipv4: '', ipv6: '', card_last4: '', card_expiry: '',
    family_members: [], notes: '', remark: '',
  }
}

export function formFromSub(s: Subscription): FormState {
  return {
    name: s.name,
    plan: s.plan || '',
    icon: s.icon || '',
    url: s.url || '',
    category_id: s.category_id,
    payment_method_id: s.payment_method_id,
    bundle_id: s.bundle_id,
    amount: String(s.amount ?? ''),
    currency: s.currency,
    billing_type: s.billing_type,
    cycle: s.cycle,
    cycle_count: String(s.cycle_count || 1),
    start_date: s.start_date,
    next_renewal_date: s.next_renewal_date || '',
    subscribed_on: s.subscribed_on || '',
    auto_renew: s.auto_renew,
    is_active: s.is_active,
    show_in_calendar: s.show_in_calendar,
    remind_days: parseRemind(s.remind_days_before),
    trial_end: s.trial_end || '',
    cancel_by: s.cancel_by || '',
    vendor: s.vendor || '',
    country: s.country || '',
    ipv4: s.ipv4 || '',
    ipv6: s.ipv6 || '',
    card_last4: s.card_last4 || '',
    card_expiry: s.card_expiry || '',
    family_members: [...(s.family_members || [])],
    notes: s.notes || '',
    remark: s.remark || '',
  }
}

/** 由开始日期推算下次续费日：从开始日起按周期顺延，直到今天或之后的第一个续费日 */
export function autoNext(start: string, cycle: Cycle, count: number): string {
  try {
    parseYMD(start)
    const anchor = initialAnchor(cycle, start, null)
    const today = todayYMD()
    let next = addCycle(start, cycle, count, anchor)
    for (let i = 0; next < today && i < 5000; i++) next = addCycle(next, cycle, count, anchor)
    return next
  } catch { return '' }
}

export type FormErrors = Partial<Record<keyof FormState, string>>

export function validate(f: FormState): FormErrors {
  const e: FormErrors = {}
  if (!f.name.trim()) e.name = '请填写名称'
  const amount = Number(f.amount || 0)
  if (f.amount.trim() && (!Number.isFinite(amount) || amount < 0)) e.amount = '金额需为不小于 0 的数字'
  if (!f.currency) e.currency = '请选择货币'
  if (f.billing_type === 'recurring') {
    const n = Number(f.cycle_count)
    if (!Number.isInteger(n) || n < 1 || n > 999) e.cycle_count = '周期数需为 1–999 的整数'
  }
  if (!isDate(f.start_date)) e.start_date = '请选择开始日期'
  if (f.billing_type === 'recurring' && f.next_renewal_date && !isDate(f.next_renewal_date)) e.next_renewal_date = '日期无效'
  if (f.subscribed_on && !isDate(f.subscribed_on)) e.subscribed_on = '日期无效'
  if (f.trial_end && !isDate(f.trial_end)) e.trial_end = '日期无效'
  if (f.cancel_by && !isDate(f.cancel_by)) e.cancel_by = '日期无效'
  if (f.card_last4 && !/^\d{4}$/.test(f.card_last4)) e.card_last4 = '请填写 4 位数字'
  if (f.card_expiry && !/^(0[1-9]|1[0-2])\/(\d{2}|\d{4})$/.test(f.card_expiry.trim())) e.card_expiry = '格式为 MM/YY，例如 08/27'
  return e
}

function isDate(v: string) {
  try { parseYMD(v); return true } catch { return false }
}

const nul = (v: string) => (v.trim() ? v.trim() : null)

/** 整理成接口需要的数据。create 时附带锚定日（与旧版前端一致） */
export function toPayload(f: FormState, mode: 'create' | 'edit'): SubscriptionInput {
  const recurring = f.billing_type === 'recurring'
  let url = f.url.trim()
  if (url && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = `https://${url}`
  const p: SubscriptionInput = {
    name: f.name.trim(),
    plan: nul(f.plan),
    icon: nul(f.icon),
    url: url || null,
    category_id: f.category_id,
    payment_method_id: f.payment_method_id,
    bundle_id: f.bundle_id,
    amount: f.billing_type === 'collect' ? 0 : Math.round(Number(f.amount || 0) * 100) / 100,
    currency: f.currency,
    billing_type: f.billing_type,
    cycle: f.cycle,
    cycle_count: recurring ? Number(f.cycle_count) || 1 : 1,
    start_date: f.start_date,
    subscribed_on: f.subscribed_on || null,
    auto_renew: recurring ? f.auto_renew : false,
    is_active: f.is_active,
    show_in_calendar: f.show_in_calendar,
    remind_days_before: (f.remind_days.length ? [...f.remind_days].sort((a, b) => b - a) : DEFAULT_REMIND).join(','),
    trial_end: f.trial_end || null,
    cancel_by: f.cancel_by || null,
    vendor: nul(f.vendor.replace(/\s+/g, ' ')),
    country: normalizeCountry(f.country),
    ipv4: nul(f.ipv4),
    ipv6: nul(f.ipv6),
    card_last4: nul(f.card_last4),
    card_expiry: nul(f.card_expiry),
    family_members: f.family_members.length ? f.family_members : null,
    notes: nul(f.notes),
    remark: nul(f.remark),
  }
  if (!recurring) p.next_renewal_date = null
  else p.next_renewal_date = f.next_renewal_date || autoNext(f.start_date, f.cycle, Number(f.cycle_count) || 1) || undefined
  if (mode === 'create') {
    try { p.billing_anchor_day = initialAnchor(f.cycle, f.start_date, f.next_renewal_date || null) } catch { /* 交给后端计算 */ }
  }
  return p
}
