// 保号卡：本质是一条 keep_action 有值的订阅。
// 截止日 = next_renewal_date，每次保号延长 = cycle × cycle_count，每次费用 = amount，余额 / 宽限期 / 号码是本 fork 加的字段。
import type { Category, Cycle, KeepAction, KeepFrom, KeepRule, Subscription, SubscriptionInput } from '@/api/types'
import { addCycle, diffDays, initialAnchor, todayYMD } from '@/lib/billing'
import { countryName } from '@/lib/countries'
import { monthlyAmount } from '@/lib/format'
import { subCycle } from '@/pages/subscriptions/model'

export const isSim = (s: Pick<Subscription, 'keep_action'>) => !!s.keep_action

/** 规则和卡用「国家 + 运营商」对应，不分大小写和空格；和后端 keep_rules.rule_key 一致 */
export const ruleKey = (country: string | null | undefined, vendor: string | null | undefined) =>
  [country, vendor].map((v) => (v || '').replace(/\s+/g, '').toLowerCase()).join('|')

export function ruleFor(sim: Pick<Subscription, 'country' | 'vendor'>, rules: KeepRule[]) {
  if (!sim.vendor) return undefined
  const key = ruleKey(sim.country, sim.vendor)
  return rules.find((r) => ruleKey(r.country, r.vendor) === key)
}

/** 网址里的站名，去掉 www. */
export function siteName(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}

export const KEEP_ACTIONS: { value: KeepAction; label: string; placeholder: string }[] = [
  { value: 'sms', label: '发短信', placeholder: '如 发 1 条短信到任意号码' },
  { value: 'topup', label: '充值', placeholder: '如 充值至少 10 镑，余额不能为 0' },
  { value: 'call', label: '打电话', placeholder: '如 拨打任意号码，接通即可' },
  { value: 'data', label: '用流量', placeholder: '如 打开数据，用一点流量' },
  { value: 'spend', label: '消费', placeholder: '如 任意一笔扣费（短信、通话、流量都算）' },
  { value: 'other', label: '其它', placeholder: '写下具体的保号方法' },
  { value: 'none', label: '永久有效', placeholder: '不用保号' },
]

export function keepActionLabel(a: KeepAction | null | undefined) {
  return KEEP_ACTIONS.find((x) => x.value === a)?.label ?? '保号'
}

export const KEEP_FROM_LABEL: Record<KeepFrom, string> = { today: '从操作当天起算', due: '从原截止日顺延' }

/** 默认提醒天数（和后端 KEEP_DEFAULT_DAYS 一致） */
export const SIM_REMIND_DEFAULT = [14, 7, 3, 1, 0]
export const SIM_REMIND_PRESETS = [30, 14, 7, 3, 1, 0]

// ---------- 状态 ----------
export type SimStatus = 'lost' | 'late' | 'soon' | 'ok' | 'forever' | 'paused' | 'none'
/** 截止日前多少天算「快到期」 */
export const SIM_SOON_DAYS = 14

export const SIM_STATUS_LABEL: Record<SimStatus, string> = {
  lost: '已过宽限期', late: '已过期', soon: '快到期', ok: '正常', forever: '永久有效', paused: '已停用', none: '未设截止日',
}

type StatusFields = Pick<Subscription, 'is_active' | 'next_renewal_date' | 'grace_days' | 'keep_action'>

export function simStatus(s: StatusFields, today = todayYMD()): SimStatus {
  if (!s.is_active) return 'paused'
  if (s.keep_action === 'none') return 'forever'
  if (!s.next_renewal_date) return 'none'
  const d = diffDays(today, s.next_renewal_date)
  if (d < 0) return s.grace_days != null && -d > s.grace_days ? 'lost' : 'late'
  return d <= SIM_SOON_DAYS ? 'soon' : 'ok'
}

/** 过期后宽限期还剩几天（0 = 今天是最后一天）；没过期或没填宽限期时返回 null */
export function graceLeft(s: StatusFields, today = todayYMD()): number | null {
  if (!s.next_renewal_date || s.grace_days == null) return null
  const d = diffDays(today, s.next_renewal_date)
  return d < 0 ? s.grace_days + d : null
}

/** 截止日那一行的说法 */
export function simDueText(s: StatusFields, today = todayYMD()): string {
  if (s.keep_action === 'none') return '不用保号'
  if (!s.next_renewal_date) return '还没填截止日，不会提醒'
  const d = diffDays(today, s.next_renewal_date)
  if (d > 1) return `还剩 ${d} 天`
  if (d === 1) return '明天截止'
  if (d === 0) return '今天截止'
  const left = graceLeft(s, today)
  if (left == null) return `已过期 ${-d} 天`
  if (left > 0) return `已过期 ${-d} 天 · 宽限期还剩 ${left} 天`
  if (left === 0) return `已过期 ${-d} 天 · 今天是宽限期最后一天`
  return `已过宽限期 ${-left} 天，号码可能已被回收`
}

/** 有效期还剩的比例（0–1）：从截止日往前推一个周期算起 */
export function validityLeft(s: Pick<Subscription, 'next_renewal_date' | 'cycle' | 'cycle_count' | 'billing_anchor_day'>, today = todayYMD()): number | null {
  if (!s.next_renewal_date) return null
  try {
    const start = subCycle(s.next_renewal_date, s.cycle, s.cycle_count, s.billing_anchor_day)
    const total = diffDays(start, s.next_renewal_date)
    if (total <= 0) return null
    return Math.min(1, Math.max(0, diffDays(today, s.next_renewal_date) / total))
  } catch { return null }
}

/** 记一次保号后的新截止日（和后端 apply_keep 一致） */
export function keepPreview(s: Pick<Subscription, 'next_renewal_date' | 'cycle' | 'cycle_count' | 'billing_anchor_day'>, mode: KeepFrom, doneOn: string): string | null {
  try {
    if (mode === 'due' && s.next_renewal_date) return addCycle(s.next_renewal_date, s.cycle, s.cycle_count, s.billing_anchor_day)
    return addCycle(doneOn, s.cycle, s.cycle_count, initialAnchor(s.cycle, doneOn, doneOn))
  } catch { return null }
}

/** 每次延长多久：180 天 / 6 个月 / 1 年 */
export function extendLabel(cycle: Cycle, count = 1) {
  const n = Math.max(1, Math.trunc(Number(count)) || 1)
  return `${n} ${{ day: '天', week: '周', month: '个月', year: '年' }[cycle]}`
}

// ---------- 列表 ----------
const STATUS_ORDER: Record<SimStatus, number> = { late: 0, soon: 1, ok: 2, forever: 3, lost: 4, none: 5, paused: 6 }

/** 已过期（宽限期内）→ 快到期 → 正常 → 已过宽限期 → 未设截止日 → 停用；同组按截止日 */
export function sortSims(list: Subscription[], today = todayYMD()): Subscription[] {
  return [...list].sort((a, b) => {
    const sa = STATUS_ORDER[simStatus(a, today)]
    const sb = STATUS_ORDER[simStatus(b, today)]
    if (sa !== sb) return sa - sb
    const da = a.next_renewal_date || '9999-12-31'
    const db = b.next_renewal_date || '9999-12-31'
    return da < db ? -1 : da > db ? 1 : a.name.localeCompare(b.name, 'zh')
  })
}

export interface SimSection { key: 'todo' | 'ok' | 'rest'; title: string; items: Subscription[] }

/** 分成三段：要处理（过期 + 快到期）、正常、其它（过宽限期 / 没填日期 / 停用） */
export function simSections(list: Subscription[], today = todayYMD()): SimSection[] {
  const sorted = sortSims(list, today)
  const of = (keys: SimStatus[]) => sorted.filter((s) => keys.includes(simStatus(s, today)))
  return ([
    { key: 'todo', title: '要处理', items: of(['late', 'soon']) },
    { key: 'ok', title: '有效期内', items: of(['ok', 'forever']) },
    { key: 'rest', title: '其它', items: of(['lost', 'none', 'paused']) },
  ] as SimSection[]).filter((x) => x.items.length > 0)
}

/** 每次费用折成基准货币 */
export function simAmountBase(s: Pick<Subscription, 'amount' | 'currency' | 'amount_in_base'>, base: string) {
  if (s.currency === base) return s.amount
  return s.amount_in_base ?? s.amount
}

export interface SimStats {
  cards: number
  countries: number
  soon: number
  late: number
  lost: number
  /** 在用卡每年保号花费（基准货币，按每次费用 ÷ 延长周期折算） */
  yearlyCost: number
  /** 最近一张要保号的卡（不含已过期） */
  next: Subscription | null
}

export function simStats(sims: Subscription[], base: string, today = todayYMD()): SimStats {
  const active = sims.filter((s) => s.is_active)
  const countries = new Set(sims.map((s) => (s.country || '').trim().toUpperCase()).filter(Boolean))
  let soon = 0, late = 0, lost = 0, yearly = 0
  for (const s of active) {
    const st = simStatus(s, today)
    if (st === 'soon') soon++
    else if (st === 'late') late++
    else if (st === 'lost') lost++
    if (s.amount > 0) yearly += monthlyAmount(simAmountBase(s, base), s.cycle, s.cycle_count) * 12
  }
  const next = sortSims(active.filter((s) => ['soon', 'ok'].includes(simStatus(s, today))), today)[0] || null
  return { cards: sims.length, countries: countries.size, soon, late, lost, yearlyCost: Math.round(yearly * 100) / 100, next }
}

// ---------- 表单 ----------
export interface SimForm {
  country: string
  vendor: string
  name: string
  phone_number: string
  keep_action: KeepAction
  keep_detail: string
  amount: string
  currency: string
  cycle: Cycle
  cycle_count: string
  keep_from: KeepFrom
  /** 运营商自动扣费：到期自动顺延，不用手动标记 */
  auto: boolean
  last_kept: string
  next_renewal_date: string
  grace_days: string
  balance: string
  remind: number[]
  notes: string
  is_active: boolean
}

export type SimFormErrors = Partial<Record<keyof SimForm, string>>

export function blankSimForm(base: string): SimForm {
  return {
    country: '', vendor: '', name: '', phone_number: '', keep_action: 'sms', keep_detail: '',
    amount: '', currency: base, cycle: 'day', cycle_count: '180', keep_from: 'today', auto: false,
    last_kept: '', next_renewal_date: '', grace_days: '', balance: '', remind: SIM_REMIND_DEFAULT, notes: '', is_active: true,
  }
}

function parseRemind(raw: string | null | undefined): number[] {
  const out = new Set<number>()
  for (const part of (raw || '').split(',')) {
    const t = part.trim()
    if (/^\d+$/.test(t) && Number(t) <= 365) out.add(Number(t))
  }
  return [...out].sort((a, b) => b - a)
}

const num = (v: number | null | undefined) => (v == null ? '' : String(v))

export function simFormFrom(s: Subscription): SimForm {
  return {
    country: s.country || '', vendor: s.vendor || '', name: s.name, phone_number: s.phone_number || '',
    keep_action: s.keep_action || 'other', keep_detail: s.keep_detail || '',
    amount: s.amount ? String(s.amount) : '', currency: s.currency, cycle: s.cycle, cycle_count: String(s.cycle_count || 1),
    keep_from: s.keep_from || 'today', auto: s.auto_renew, last_kept: s.last_renewed_at || '', next_renewal_date: s.next_renewal_date || '',
    grace_days: num(s.grace_days), balance: num(s.balance), remind: parseRemind(s.remind_days_before), notes: s.notes || '',
    is_active: s.is_active,
  }
}

/** 没填名称时用「国家 运营商」 */
export function simDefaultName(f: Pick<SimForm, 'country' | 'vendor'>) {
  return [f.country ? countryName(f.country) : '', f.vendor.trim()].filter(Boolean).join(' ')
}

const isNum = (v: string) => v.trim() !== '' && Number.isFinite(Number(v))

export function validateSimForm(f: SimForm): SimFormErrors {
  const e: SimFormErrors = {}
  if (!f.name.trim() && !simDefaultName(f)) e.name = '填一下名称，或者国家和运营商'
  if (f.name.length > 128) e.name = '名称最多 128 个字'
  if (f.phone_number.length > 32) e.phone_number = '号码最多 32 位'
  if (f.keep_detail.length > 255) e.keep_detail = '最多 255 个字'
  if (f.amount.trim() !== '' && (!isNum(f.amount) || Number(f.amount) < 0)) e.amount = '费用需要是不小于 0 的数字'
  const count = Number(f.cycle_count)
  const forever = f.keep_action === 'none'
  if (!forever && (!Number.isInteger(count) || count < 1 || count > 3650)) e.cycle_count = '填 1–3650 的整数'
  if (!forever && !f.next_renewal_date) e.next_renewal_date = '请填截止日，不知道的话填上次保号日期自动推算'
  if (f.grace_days.trim() !== '') {
    const g = Number(f.grace_days)
    if (!Number.isInteger(g) || g < 0 || g > 3650) e.grace_days = '填 0–3650 的整数'
  }
  if (f.balance.trim() !== '' && !isNum(f.balance)) e.balance = '余额需要是数字'
  return e
}

/** 电信运营商分类（系统预置「电信运营商 / Carrier (SIM 保号)」） */
export function carrierCategoryId(categories: Category[] | undefined): number | null {
  const c = (categories || []).find((x) => /carrier|运营商|sim/i.test(x.name))
  return c?.id ?? null
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function simPayload(f: SimForm, opts: { create: boolean; categoryId?: number | null }): SubscriptionInput {
  const forever = f.keep_action === 'none'
  const body: SubscriptionInput = {
    name: f.name.trim() || simDefaultName(f),
    vendor: f.vendor.trim() || null,
    country: f.country.trim() || null,
    phone_number: f.phone_number.trim() || null,
    keep_action: f.keep_action,
    keep_detail: f.keep_detail.trim() || null,
    keep_from: f.keep_from,
    amount: forever || f.amount.trim() === '' ? 0 : round2(Number(f.amount)),
    currency: f.currency,
    cycle: f.cycle,
    cycle_count: Number(f.cycle_count) || 1,
    next_renewal_date: forever ? null : f.next_renewal_date,
    last_renewed_at: f.last_kept || null,
    grace_days: f.grace_days.trim() === '' ? null : Number(f.grace_days),
    balance: f.balance.trim() === '' ? null : round2(Number(f.balance)),
    remind_days_before: (f.remind.length ? f.remind : SIM_REMIND_DEFAULT).join(','),
    notes: f.notes.trim() || null,
    is_active: f.is_active,
    billing_type: 'recurring',
    auto_renew: f.auto && !forever,
  }
  if (opts.create) {
    body.category_id = opts.categoryId ?? null
  }
  return body
}
