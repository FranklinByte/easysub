// 续费日期计算，和后端 backend/app/billing.py 保持一致（月末日期不漂移）。
import type { Cycle } from '@/api/types'

export interface YMD { year: number; month: number; day: number }

export const daysInMonth = (year: number, month: number) =>
  [31, year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]

export function parseYMD(value: string): YMD {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('日期格式不正确')
  const [year, month, day] = value.split('-').map(Number)
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) throw new Error('日期无效')
  return { year, month, day }
}

export function formatYMD({ year, month, day }: YMD): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function todayYMD(): string {
  const d = new Date()
  return formatYMD({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() })
}

/** 月付/年付的锚定日：短月时回落到月末，之后再回到这一天 */
export function initialAnchor(cycle: Cycle, start: string, renewal?: string | null, anchor?: number | string | null): number | null {
  if (cycle !== 'month' && cycle !== 'year') return null
  if (anchor != null && anchor !== '') {
    const day = Number(anchor)
    if (!Number.isInteger(day) || day < 1 || day > 31) throw new Error('锚定日必须为 1–31')
    return day
  }
  const startDay = parseYMD(start).day
  if (!renewal) return startDay
  const { year, month, day } = parseYMD(renewal)
  return day === Math.min(startDay, daysInMonth(year, month)) ? startDay : day
}

export function addCycle(ymd: string, cycle: Cycle, count = 1, anchorDay: number | null = null): string {
  let { year, month, day } = parseYMD(ymd)
  const n = Math.max(1, Math.trunc(Number(count)) || 1)
  if (cycle === 'day' || cycle === 'week') {
    day += n * (cycle === 'week' ? 7 : 1)
    while (day > daysInMonth(year, month)) {
      day -= daysInMonth(year, month)
      if (++month > 12) { month = 1; year++ }
    }
  } else {
    const index = month - 1 + n * (cycle === 'year' ? 12 : 1)
    year += Math.floor(index / 12)
    month = (index % 12) + 1
    day = Math.min(anchorDay || day, daysInMonth(year, month))
  }
  return formatYMD({ year, month, day })
}

/** 两个日期相差的天数（b - a），按本地日历日计算 */
export function diffDays(a: string, b: string): number {
  const pa = parseYMD(a)
  const pb = parseYMD(b)
  const ta = Date.UTC(pa.year, pa.month - 1, pa.day)
  const tb = Date.UTC(pb.year, pb.month - 1, pb.day)
  return Math.round((tb - ta) / 86_400_000)
}

/** 距今天还有几天（负数表示已过期几天） */
export function daysFromToday(ymd: string | null | undefined): number | null {
  if (!ymd) return null
  try { return diffDays(todayYMD(), ymd) } catch { return null }
}
