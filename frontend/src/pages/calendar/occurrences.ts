// 日历上的「哪天要续费」：从每个订阅的下次续费日往前、往后按周期推算出可见范围内的所有日期。
// 推算规则和后端 billing.add_cycle 一致（月付/年付按锚定日，短月回落到月末、之后再回到原日期）。
// 另外把车友（车队）的下次缴费日作为「收车费」事项放进日历，只取下次缴费日，不往后推算。
import type { Cycle, ShareMember, Subscription } from '@/api/types'
import { addCycle, daysInMonth, diffDays, formatYMD, initialAnchor, parseYMD } from '@/lib/billing'
import { SOON_DAYS, subStatus } from '@/lib/format'

/**
 * due       下次续费日（订阅上记录的真实日期，可能已过期）
 * projected 下次续费日之后按周期推算的日期（预估，只取今天及以后）
 * past      下次续费日之前按周期倒推的日期（往期，推算，只取开始日期到今天之间）
 * trial / cancel  试用结束日、取消截止日
 * collect   车友的下次缴费日（要去收车费）；sub 是母号，member 是车友
 */
export type OccKind = 'due' | 'projected' | 'past' | 'trial' | 'cancel' | 'collect'

export interface Occurrence {
  id: string
  sub: Subscription
  date: string
  kind: OccKind
  /** 折算成基准货币的这一笔金额；截止提醒为 0；收车费是车友每期车费（不计入续费合计） */
  amount: number
  /** 只有 collect 有：这一笔是哪位车友的 */
  member?: ShareMember
}

/** 视觉/语义上的分组：决定颜色和图例 */
export type OccTone = 'late' | 'soon' | 'ok' | 'keep' | 'projected' | 'past' | 'deadline' | 'collect'

export const TONE_LABEL: Record<OccTone, string> = {
  late: '已过期',
  soon: `${SOON_DAYS} 天内`,
  ok: '待续费',
  keep: '保号',
  projected: '预估',
  past: '往期',
  deadline: '截止日',
  collect: '收车费',
}

export const KIND_LABEL: Record<OccKind, string> = {
  due: '续费',
  projected: '预估续费',
  past: '往期续费',
  trial: '试用结束',
  cancel: '取消截止',
  collect: '收车费',
}

export function isBilling(o: Occurrence) {
  return o.kind === 'due' || o.kind === 'projected' || o.kind === 'past'
}

/** 是否是手机卡保号事项（不含永久卡） */
export function isKeepOcc(o: Occurrence) {
  return isBilling(o) && !!o.sub.keep_action && o.sub.keep_action !== 'none'
}

export function occTone(o: Occurrence, today: string): OccTone {
  if (o.kind === 'collect') return 'collect'
  if (o.kind === 'trial' || o.kind === 'cancel') return 'deadline'
  if (o.kind === 'past') return 'past'
  if (o.kind === 'projected') return 'projected'
  // 'due' 就是订阅上记录的下次续费日，状态和订阅本身一致
  const d = diffDays(today, o.date)
  const st = subStatus(o.sub)
  if (st === 'late' || d < 0) return 'late'
  if (st === 'soon' || d <= SOON_DAYS) return 'soon'
  if (o.sub.keep_action && o.sub.keep_action !== 'none') return 'keep'
  return 'ok'
}

/** 这一笔折算成基准货币的金额（没有汇率时，同币种原样返回，否则按 0 计） */
export function baseAmount(s: Subscription, base: string) {
  if (s.amount_in_base != null) return s.amount_in_base
  return s.currency === base ? s.amount : 0
}

/** 在 ymd 上平移 steps 个周期单位（可为负数），月/年按锚定日处理 */
export function shiftCycle(ymd: string, cycle: Cycle, steps: number, anchor: number | null): string {
  if (steps === 0) return ymd
  if (steps > 0) return addCycle(ymd, cycle, steps, anchor)
  const { year, month, day } = parseYMD(ymd)
  if (cycle === 'day' || cycle === 'week') {
    const t = Date.UTC(year, month - 1, day) + steps * (cycle === 'week' ? 7 : 1) * 86_400_000
    const d = new Date(t)
    return formatYMD({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() })
  }
  const index = month - 1 + steps * (cycle === 'year' ? 12 : 1)
  const y = year + Math.floor(index / 12)
  const m = (((index % 12) + 12) % 12) + 1
  return formatYMD({ year: y, month: m, day: Math.min(anchor || day, daysInMonth(y, m)) })
}

const APPROX_DAYS: Record<Cycle, number> = { day: 1, week: 7, month: 30.436875, year: 365.2425 }

function anchorOf(s: Subscription): number | null {
  try {
    return initialAnchor(s.cycle, s.start_date, s.next_renewal_date, s.billing_anchor_day)
  } catch {
    return null
  }
}

export interface RangeOptions {
  /** 只算勾选了「显示在日历」的订阅（日历页用；支出预估不看这个开关） */
  calendarOnly?: boolean
  /** 是否带上试用结束 / 取消截止 */
  deadlines?: boolean
  /** 基准货币 */
  base: string
  today: string
}

/** 计算 [from, to]（含两端）内的所有续费日与截止日，按日期排序 */
export function occurrencesBetween(subs: Subscription[], from: string, to: string, opt: RangeOptions): Occurrence[] {
  const out: Occurrence[] = []
  for (const s of subs) {
    if (!s.is_active) continue
    if (opt.calendarOnly && s.show_in_calendar === false) continue

    if (opt.deadlines) {
      if (s.trial_end && s.trial_end >= from && s.trial_end <= to) out.push({ id: `${s.id}-trial`, sub: s, date: s.trial_end, kind: 'trial', amount: 0 })
      if (s.cancel_by && s.cancel_by >= from && s.cancel_by <= to) out.push({ id: `${s.id}-cancel`, sub: s, date: s.cancel_by, kind: 'cancel', amount: 0 })
    }

    if (s.billing_type !== 'recurring' || !s.next_renewal_date) continue
    const next = s.next_renewal_date
    const count = Math.max(1, Math.trunc(s.cycle_count) || 1)
    const anchor = anchorOf(s)
    const amount = baseAmount(s, opt.base)
    const period = APPROX_DAYS[s.cycle] * count
    let k: number
    try {
      k = Math.floor(diffDays(next, from) / period) - 1
    } catch {
      continue
    }
    for (let guard = 0; guard < 1000; guard++, k++) {
      let d: string
      try { d = shiftCycle(next, s.cycle, k * count, anchor) } catch { break }
      if (d < from) continue
      if (d > to) break
      if (k === 0) {
        out.push({ id: `${s.id}-${d}`, sub: s, date: d, kind: 'due', amount })
      } else if (k > 0) {
        if (d >= opt.today && (!s.end_date || d <= s.end_date)) out.push({ id: `${s.id}-${d}`, sub: s, date: d, kind: 'projected', amount })
      } else if (d >= s.start_date && d <= opt.today) {
        out.push({ id: `${s.id}-${d}`, sub: s, date: d, kind: 'past', amount })
      }
    }
  }
  return out.sort(compareOcc)
}

const KIND_ORDER: Record<OccKind, number> = { due: 0, projected: 1, past: 2, collect: 3, cancel: 4, trial: 5 }

/** 同一天里：续费在前、收车费其次、截止日最后；同类按金额从大到小 */
export function compareOcc(a: Occurrence, b: Occurrence) {
  return a.date.localeCompare(b.date) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || b.amount - a.amount
}

/** 在车车友的下次缴费日落在 [from, to]（含两端）内的，生成「收车费」事项 */
export function memberOccurrencesBetween(members: ShareMember[], subs: Subscription[], from: string, to: string, base: string): Occurrence[] {
  const subMap = new Map(subs.map((s) => [s.id, s]))
  const out: Occurrence[] = []
  for (const m of members) {
    const d = m.next_due_date
    if (!m.is_active || !d || d < from || d > to) continue
    const sub = subMap.get(m.subscription_id)
    if (!sub) continue
    const amount = m.amount_in_base != null ? m.amount_in_base : m.currency === base ? m.amount : 0
    out.push({ id: `m${m.id}-${d}`, sub, member: m, date: d, kind: 'collect', amount })
  }
  return out.sort(compareOcc)
}

/** 合并两组已排序的事项 */
export function mergeOccurrences(a: Occurrence[], b: Occurrence[]): Occurrence[] {
  if (!b.length) return a
  if (!a.length) return b
  return [...a, ...b].sort(compareOcc)
}

// ---------- 月份工具 ----------
export interface YM { year: number; month: number } // month: 1–12

export function monthStart({ year, month }: YM) {
  return formatYMD({ year, month, day: 1 })
}
export function monthEnd({ year, month }: YM) {
  return formatYMD({ year, month, day: daysInMonth(year, month) })
}
export function addMonths({ year, month }: YM, n: number): YM {
  const index = month - 1 + n
  return { year: year + Math.floor(index / 12), month: (((index % 12) + 12) % 12) + 1 }
}
export function ymOf(ymd: string): YM {
  const { year, month } = parseYMD(ymd)
  return { year, month }
}
export function sameYM(a: YM, b: YM) {
  return a.year === b.year && a.month === b.month
}
export function ymLabel({ year, month }: YM) {
  return `${year}年${month}月`
}
