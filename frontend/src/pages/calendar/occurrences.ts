// 日历上的「哪天要续费」：从每个订阅的下次续费日往前、往后按周期推算出可见范围内的所有日期。
// 推算规则和后端 billing.add_cycle 一致（月付/年付按锚定日，短月回落到月末、之后再回到原日期）。
import type { Cycle, Subscription } from '@/api/types'
import { addCycle, daysInMonth, diffDays, formatYMD, initialAnchor, parseYMD } from '@/lib/billing'
import { SOON_DAYS, subStatus } from '@/lib/format'

/**
 * due       下次续费日（订阅上记录的真实日期，可能已过期）
 * projected 下次续费日之后按周期推算的日期（预估，只取今天及以后）
 * past      下次续费日之前按周期倒推的日期（往期，推算，只取开始日期到今天之间）
 * trial / cancel  试用结束日、取消截止日
 */
export type OccKind = 'due' | 'projected' | 'past' | 'trial' | 'cancel'

export interface Occurrence {
  id: string
  sub: Subscription
  date: string
  kind: OccKind
  /** 折算成基准货币的这一笔金额；截止提醒为 0 */
  amount: number
}

/** 视觉/语义上的分组：决定颜色和图例 */
export type OccTone = 'late' | 'soon' | 'ok' | 'projected' | 'past' | 'deadline'

export const TONE_LABEL: Record<OccTone, string> = {
  late: '已过期',
  soon: `${SOON_DAYS} 天内`,
  ok: '待续费',
  projected: '预估',
  past: '往期',
  deadline: '截止日',
}

export const KIND_LABEL: Record<OccKind, string> = {
  due: '续费',
  projected: '预估续费',
  past: '往期续费',
  trial: '试用结束',
  cancel: '取消截止',
}

export function isBilling(o: Occurrence) {
  return o.kind === 'due' || o.kind === 'projected' || o.kind === 'past'
}

export function occTone(o: Occurrence, today: string): OccTone {
  if (o.kind === 'trial' || o.kind === 'cancel') return 'deadline'
  if (o.kind === 'past') return 'past'
  if (o.kind === 'projected') return 'projected'
  // 'due' 就是订阅上记录的下次续费日，状态和订阅本身一致
  const d = diffDays(today, o.date)
  const st = subStatus(o.sub)
  if (st === 'late' || d < 0) return 'late'
  if (st === 'soon' || d <= SOON_DAYS) return 'soon'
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
  const order: Record<OccKind, number> = { due: 0, projected: 1, past: 2, cancel: 3, trial: 4 }
  return out.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind] || b.amount - a.amount)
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
