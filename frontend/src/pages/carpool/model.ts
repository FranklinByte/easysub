// 车队页的纯计算：车友状态、金额折算、按母号分组、待收列表、订阅时长、收款后的下次缴费日、车友表单。
// 母号 = 有车友的订阅，没有单独的类型。日期一律是 'YYYY-MM-DD'。
import type { Cycle, ShareMember, ShareMemberInput, SharePayment, Subscription } from '@/api/types'
import { addCycle, daysInMonth, diffDays, initialAnchor, parseYMD, todayYMD } from '@/lib/billing'
import { SOON_DAYS, money, monthlyAmount, type SubStatus } from '@/lib/format'
import { normalizeContact } from '@/lib/contact'

// ---------- 车友状态 ----------
/** late 逾期未收 / soon 7 天内到期 / ok 正常 / off 已下车 / none 没填缴费日 / vacant 空位（还没人上车） */
export type MemberStatus = 'late' | 'soon' | 'ok' | 'off' | 'none' | 'vacant'

export const MEMBER_STATUS_LABEL: Record<MemberStatus, string> = {
  late: '逾期未收', soon: '即将到期', ok: '正常', off: '已下车', none: '未设日期', vacant: '空位',
}

/** 对应到 <StatusBadge> 的颜色 */
export const MEMBER_BADGE: Record<MemberStatus, SubStatus> = {
  late: 'late', soon: 'soon', ok: 'ok', off: 'paused', none: 'none', vacant: 'none',
}

/** 缴费日文字颜色 */
export const MEMBER_DAY_TONE: Record<MemberStatus, string> = {
  late: 'text-late', soon: 'text-soon', ok: 'text-muted', off: 'text-faint', none: 'text-faint', vacant: 'text-faint',
}

type StatusFields = Pick<ShareMember, 'is_active' | 'next_due_date'> & { vacant?: boolean }

export function memberStatus(m: StatusFields, today = todayYMD()): MemberStatus {
  if (!m.is_active) return 'off'
  if (m.vacant) return 'vacant'
  if (!m.next_due_date) return 'none'
  let d: number
  try { d = diffDays(today, m.next_due_date) } catch { return 'none' }
  if (d < 0) return 'late'
  if (d <= SOON_DAYS) return 'soon'
  return 'ok'
}

/** 需要去收钱的：已逾期，或 7 天内（含今天）到期 */
export function isPending(m: StatusFields, today = todayYMD()) {
  const st = memberStatus(m, today)
  return st === 'late' || st === 'soon'
}

// ---------- 金额 ----------
/** 每期车费折算成基准货币（没有汇率时同币种原样，否则按 0 计） */
export function memberBase(m: Pick<ShareMember, 'amount' | 'currency' | 'amount_in_base'>, base: string) {
  if (m.amount_in_base != null) return m.amount_in_base
  return m.currency === base ? m.amount : 0
}

/** 车友每月折合多少（基准货币） */
export function memberMonthly(m: Pick<ShareMember, 'amount' | 'currency' | 'amount_in_base' | 'cycle' | 'cycle_count'>, base: string) {
  return monthlyAmount(memberBase(m, base), m.cycle, m.cycle_count)
}

/** 母号每月成本（基准货币）；停用或买断的不算 */
export function subMonthlyCost(s: Pick<Subscription, 'amount' | 'currency' | 'amount_in_base' | 'cycle' | 'cycle_count' | 'billing_type' | 'is_active'>, base: string) {
  if (s.billing_type !== 'recurring' || !s.is_active) return 0
  const amount = s.amount_in_base != null ? s.amount_in_base : s.currency === base ? s.amount : 0
  return monthlyAmount(amount, s.cycle, s.cycle_count)
}

/** 金额保留两位小数，避免 0.1 + 0.2 这种尾巴 */
export const round2 = (n: number) => Math.round(n * 100) / 100

// ---------- 按母号分组 ----------
export interface Fleet {
  sub: Subscription
  /** 全部车友：在车的在前，然后按 sort、id */
  members: ShareMember[]
  /** 在车车友（不含空位） */
  active: ShareMember[]
  /** 空位（在用的车位，还没人上车） */
  vacant: ShareMember[]
  /** 在车车友每月车费合计（基准货币） */
  income: number
  /** 空位都坐满后每月能多收多少（基准货币） */
  potential: number
  /** 同一个组合里没有车友的订阅（如拼车用的几台服务器），成本算进这辆车 */
  shared: Subscription[]
  /** 母号 + shared 每月成本（基准货币） */
  cost: number
  /** income - cost：正数是结余，负数是自付 */
  net: number
}

/** 在车的在前，然后空位，已下车的最后 */
function memberRank(m: ShareMember) {
  return !m.is_active ? 2 : m.vacant ? 1 : 0
}

function compareMembers(a: ShareMember, b: ShareMember) {
  return memberRank(a) - memberRank(b) || a.sort - b.sort || a.id - b.id
}

/** 有车友的订阅才是母号；按母号的下次续费日排序（没日期的排最后） */
export function buildFleets(subs: Subscription[], members: ShareMember[], base: string): Fleet[] {
  const bySub = new Map<number, ShareMember[]>()
  for (const m of members) {
    if (!bySub.has(m.subscription_id)) bySub.set(m.subscription_id, [])
    bySub.get(m.subscription_id)!.push(m)
  }
  // 组合里只有一辆车时，组合里其它订阅的成本才归它；有几辆车就说不清该算谁的，只在账目页按组合合计
  const carsIn = (bundle: number) => subs.filter((s) => s.bundle_id === bundle && bySub.has(s.id)).length
  const out: Fleet[] = []
  for (const sub of subs) {
    const list = bySub.get(sub.id)
    if (!list?.length) continue
    const sorted = [...list].sort(compareMembers)
    const active = sorted.filter((m) => m.is_active && !m.vacant)
    const vacant = sorted.filter((m) => m.is_active && m.vacant)
    const income = round2(active.reduce((n, m) => n + memberMonthly(m, base), 0))
    const potential = round2(vacant.reduce((n, m) => n + memberMonthly(m, base), 0))
    const shared = sub.is_active && sub.bundle_id != null && carsIn(sub.bundle_id) === 1
      ? subs.filter((s) => s.id !== sub.id && s.bundle_id === sub.bundle_id && subMonthlyCost(s, base) > 0) : []
    const cost = round2([sub, ...shared].reduce((n, s) => n + subMonthlyCost(s, base), 0))
    out.push({ sub, members: sorted, active, vacant, income, potential, shared, cost, net: round2(income - cost) })
  }
  return out.sort((a, b) => {
    const da = a.sub.next_renewal_date
    const db = b.sub.next_renewal_date
    if (da && db && da !== db) return da.localeCompare(db)
    if (!da !== !db) return da ? -1 : 1
    return a.sub.name.localeCompare(b.sub.name, 'zh-CN')
  })
}

export interface PendingItem { member: ShareMember; sub: Subscription }

/** 所有母号里已逾期和 7 天内到期的在车车友，按缴费日排序 */
export function pendingMembers(members: ShareMember[], subs: Subscription[] | Map<number, Subscription>, today = todayYMD()): PendingItem[] {
  const map = subs instanceof Map ? subs : new Map(subs.map((s) => [s.id, s]))
  const out: PendingItem[] = []
  for (const m of members) {
    const sub = map.get(m.subscription_id)
    if (sub && isPending(m, today)) out.push({ member: m, sub })
  }
  return out.sort((a, b) => a.member.next_due_date!.localeCompare(b.member.next_due_date!) || a.member.name.localeCompare(b.member.name, 'zh-CN'))
}

export interface CarpoolStats {
  fleets: number
  activeMembers: number
  offMembers: number
  /** 空位数和坐满后每月能多收的车费 */
  vacantSeats: number
  vacantIncome: number
  /** 在车车友每月车费合计 */
  monthlyIncome: number
  /** 母号每月成本合计 */
  monthlyCost: number
  overdueCount: number
  /** 逾期车友各欠一期的金额合计 */
  overdueAmount: number
  soonCount: number
  soonAmount: number
}

export function carpoolStats(fleets: Fleet[], base: string, today = todayYMD()): CarpoolStats {
  const s: CarpoolStats = { fleets: fleets.length, activeMembers: 0, offMembers: 0, vacantSeats: 0, vacantIncome: 0, monthlyIncome: 0, monthlyCost: 0, overdueCount: 0, overdueAmount: 0, soonCount: 0, soonAmount: 0 }
  for (const f of fleets) {
    s.monthlyIncome += f.income
    s.monthlyCost += f.cost
    s.vacantIncome += f.potential
    for (const m of f.members) {
      const st = memberStatus(m, today)
      if (st === 'off') { s.offMembers++; continue }
      if (st === 'vacant') { s.vacantSeats++; continue }
      s.activeMembers++
      if (st === 'late') { s.overdueCount++; s.overdueAmount += memberBase(m, base) }
      if (st === 'soon') { s.soonCount++; s.soonAmount += memberBase(m, base) }
    }
  }
  s.monthlyIncome = round2(s.monthlyIncome)
  s.monthlyCost = round2(s.monthlyCost)
  s.vacantIncome = round2(s.vacantIncome)
  s.overdueAmount = round2(s.overdueAmount)
  s.soonAmount = round2(s.soonAmount)
  return s
}

/** 新建车队时可选的母号：还没有车友的订阅。启用的、周期订阅在前，再按下次续费日 */
export function fleetCandidates(subs: Subscription[], members: ShareMember[]): Subscription[] {
  const taken = new Set(members.map((m) => m.subscription_id))
  const rank = (s: Subscription) => (s.is_active ? 0 : 2) + (s.billing_type === 'recurring' ? 0 : 1)
  return subs
    .filter((s) => !taken.has(s.id))
    .sort((a, b) => rank(a) - rank(b) || (a.next_renewal_date || '9999').localeCompare(b.next_renewal_date || '9999') || a.name.localeCompare(b.name, 'zh-CN'))
}

// ---------- 收款 ----------
export type PayMode = 'due' | 'today'

/** 记一笔收款后的下次缴费日，和后端 pay_member 一致：due 从原缴费日顺延一个周期，today 从今天起算；没有原缴费日时按今天 */
export function payPreview(m: Pick<ShareMember, 'next_due_date' | 'cycle' | 'cycle_count' | 'billing_anchor_day'>, mode: PayMode, today = todayYMD()): string | null {
  try {
    if (mode === 'due' && m.next_due_date) return addCycle(m.next_due_date, m.cycle, m.cycle_count, m.billing_anchor_day)
    return addCycle(today, m.cycle, m.cycle_count, initialAnchor(m.cycle, today, today))
  } catch {
    return null
  }
}

/** 删除这笔收款会不会把下次缴费日退回去（和后端 delete_payment 的判断一致） */
export function deleteRestoresDue(p: SharePayment, all: SharePayment[], m: Pick<ShareMember, 'next_due_date'>) {
  if (!all.length || p.prev_due_date == null) return false
  const latest = all.reduce((x, y) => (y.id > x.id ? y : x))
  return latest.id === p.id && m.next_due_date === p.new_due_date
}

/** 最新记的一笔（按 id，而不是收款日期） */
export function latestPayment(all: SharePayment[]): SharePayment | null {
  return all.reduce<SharePayment | null>((x, y) => (!x || y.id > x.id ? y : x), null)
}

// ---------- 催款话术 ----------
/** 发给车友的一句话：快到期、今天到期、已逾期各一种说法。只收款的项目名字本身就是要收的钱，不加「车费」 */
export function dunText(m: Pick<ShareMember, 'amount' | 'currency' | 'next_due_date'>, sub: Pick<Subscription, 'name' | 'billing_type'>, today = todayYMD()): string {
  const what = `${sub.billing_type === 'collect' ? sub.name : `${sub.name} 的车费`} ${money(m.amount, m.currency)}`
  let d: number | null = null
  try { if (m.next_due_date) d = diffDays(today, m.next_due_date) } catch { /* 日期坏了就不提日期 */ }
  if (d === null) return `你好，${what} 该交了，方便时转我一下，谢谢。`
  const day = monthDay(m.next_due_date)
  if (d > 0) return `你好，${what} ${day}到期（还有 ${d} 天），方便时转我一下，谢谢。`
  if (d === 0) return `你好，${what} 今天到期，方便时转我一下，谢谢。`
  return `你好，${what} ${day}就到期了，已经过了 ${-d} 天，麻烦尽快转我一下，谢谢。`
}

// ---------- 日期文字 ----------
/** 2025-03-12 → 2025年3月12日（总是带年份） */
export function fullDate(ymd: string | null | undefined) {
  if (!ymd) return '—'
  try {
    const { year, month, day } = parseYMD(ymd)
    return `${year}年${month}月${day}日`
  } catch { return ymd }
}

/** 2027-01-17 → 1月17日（不带年份，用在提示里） */
export function monthDay(ymd: string | null | undefined) {
  if (!ymd) return '—'
  try {
    const { month, day } = parseYMD(ymd)
    return `${month}月${day}日`
  } catch { return ymd }
}

/** 订阅了多久：已 12 天 / 已 9 个月 / 已 1 年 3 个月；日期在未来或无效时返回 null */
export function sinceText(from: string | null | undefined, today = todayYMD()): string | null {
  if (!from) return null
  let days: number
  try { days = diffDays(from, today) } catch { return null }
  if (days < 0) return null
  const a = parseYMD(from)
  const b = parseYMD(today)
  let months = (b.year - a.year) * 12 + (b.month - a.month)
  // 没到同一天算不满一个月；但今天是月末、而开始日更大（如 1 月 31 日 → 2 月 28 日）算满
  if (b.day < a.day && b.day !== daysInMonth(b.year, b.month)) months--
  if (months < 1) return days === 0 ? '今天开通' : `已 ${days} 天`
  const y = Math.floor(months / 12)
  const mo = months % 12
  if (!y) return `已 ${mo} 个月`
  return mo ? `已 ${y} 年 ${mo} 个月` : `已 ${y} 年`
}

// ---------- 提醒天数 ----------
export const MEMBER_REMIND_DEFAULT = [3, 1, 0]
export const MEMBER_REMIND_PRESETS = [7, 5, 3, 2, 1, 0]

export function parseRemind(raw: string | null | undefined): number[] {
  const out = new Set<number>()
  for (const part of (raw || '').split(',')) {
    const t = part.trim()
    if (/^\d+$/.test(t) && Number(t) <= 365) out.add(Number(t))
  }
  return [...out].sort((a, b) => b - a)
}

export function formatRemind(days: number[]) {
  return [...new Set(days)].sort((a, b) => b - a).join(',')
}

export function remindLabel(n: number) {
  return n === 0 ? '当天' : `${n} 天`
}

export function remindHint(days: number[]) {
  const list = days.length ? days : MEMBER_REMIND_DEFAULT
  const pos = list.filter((n) => n > 0)
  const parts = [pos.length ? `缴费日前 ${pos.join('、')} 天` : '', list.includes(0) ? '当天' : ''].filter(Boolean)
  return `${days.length ? '' : '都不选时按默认：'}${parts.join('和')}提醒你去收；逾期后第 1、3、7 天及之后每 7 天再提醒。只发给你，不会联系车友`
}

// ---------- 车友表单 ----------
export interface MemberForm {
  name: string
  contact: string
  amount: string
  currency: string
  cycle: Cycle
  cycle_count: string
  next_due_date: string
  joined_on: string
  remind: number[]
  notes: string
  is_active: boolean
  /** 空位：还没人上车 */
  vacant: boolean
}

export type MemberFormErrors = Partial<Record<keyof MemberForm, string>>

/** 新车友：货币、周期、下次缴费日默认跟母号一致；空位叫「空位」，没有缴费日 */
export function blankMemberForm(sub: Pick<Subscription, 'currency' | 'cycle' | 'cycle_count' | 'billing_type' | 'next_renewal_date'>, vacant = false): MemberForm {
  const recurring = sub.billing_type === 'recurring'
  return {
    name: vacant ? '空位' : '',
    contact: '',
    amount: '',
    currency: sub.currency,
    cycle: recurring ? sub.cycle : 'month',
    cycle_count: String(recurring ? Math.max(1, sub.cycle_count || 1) : 1),
    next_due_date: vacant ? '' : sub.next_renewal_date || '',
    joined_on: '',
    remind: [...MEMBER_REMIND_DEFAULT],
    notes: '',
    is_active: true,
    vacant,
  }
}

export function memberFormFrom(m: ShareMember): MemberForm {
  return {
    name: m.name,
    contact: m.contact || '',
    amount: String(m.amount),
    currency: m.currency,
    cycle: m.cycle,
    cycle_count: String(m.cycle_count),
    next_due_date: m.next_due_date || '',
    joined_on: m.joined_on || '',
    remind: parseRemind(m.remind_days_before),
    notes: m.notes || '',
    is_active: m.is_active,
    vacant: !!m.vacant,
  }
}

function validDate(v: string) {
  if (!v) return true
  try { parseYMD(v); return true } catch { return false }
}

export function validateMemberForm(f: MemberForm): MemberFormErrors {
  const e: MemberFormErrors = {}
  const name = f.name.trim()
  if (!name) e.name = '请填写车友的名字'
  else if (name.length > 64) e.name = '名字最多 64 个字'
  if (normalizeContact(f.contact.trim()).length > 128) e.contact = '联系方式最多 128 个字'
  if (f.amount.trim() === '') e.amount = '请填写每期车费（免费上车填 0）'
  else if (!Number.isFinite(Number(f.amount)) || Number(f.amount) < 0) e.amount = '车费需要是不小于 0 的数字'
  const n = Number(f.cycle_count)
  if (!Number.isInteger(n) || n < 1 || n > 120) e.cycle_count = '周期数需要是 1–120 的整数'
  if (!f.currency.trim()) e.currency = '请选择货币'
  if (!validDate(f.next_due_date)) e.next_due_date = '日期无效'
  if (!validDate(f.joined_on)) e.joined_on = '日期无效'
  return e
}

/** 表单 → 接口字段。新建时下次缴费日留空，后端会用母号的下次续费日 */
export function memberPayload(f: MemberForm): ShareMemberInput {
  return {
    name: f.name.trim(),
    contact: normalizeContact(f.contact.trim()) || null,
    amount: round2(Number(f.amount)),
    currency: f.currency.trim().toUpperCase(),
    cycle: f.cycle,
    cycle_count: Number(f.cycle_count),
    next_due_date: f.next_due_date || null,
    joined_on: f.joined_on || null,
    remind_days_before: formatRemind(f.remind),
    is_active: f.is_active,
    vacant: f.vacant,
    notes: f.notes.trim() || null,
    ...(f.vacant ? { next_due_date: null } : {}),
  }
}
