import type { Cycle, Subscription } from '@/api/types'
import { daysFromToday, parseYMD } from './billing'

const FALLBACK_SYMBOLS: Record<string, string> = {
  CNY: '¥', USD: '$', EUR: '€', GBP: '£', JPY: '¥', HKD: 'HK$', TWD: 'NT$', KRW: '₩', SGD: 'S$',
  AUD: 'A$', CAD: 'C$', RUB: '₽', TRY: '₺', INR: '₹', CHF: 'CHF ', THB: '฿', MYR: 'RM', PHP: '₱', VND: '₫',
}

let symbolTable: Record<string, string> = {}
/** 由 App 在拿到 /api/currencies 后调用，让自定义货币也有符号 */
export function setCurrencySymbols(list: { code: string; symbol: string }[]) {
  symbolTable = Object.fromEntries(list.filter((c) => c.symbol).map((c) => [c.code, c.symbol]))
}

export function currencySymbol(code: string) {
  return symbolTable[code] || FALLBACK_SYMBOLS[code] || `${code} `
}

/** 金额保留两位小数，避免 0.1 + 0.2 这种尾巴 */
export const round2 = (n: number) => Math.round(n * 100) / 100

/** 相对今天的简短说法：今天 / 明天 / 昨天 / 3 天后 / 5 天前 */
export function relDay(date: string) {
  const d = daysFromToday(date) ?? 0
  if (d === 0) return '今天'
  if (d === 1) return '明天'
  if (d === -1) return '昨天'
  return d > 0 ? `${d} 天后` : `${-d} 天前`
}

/** 金额：¥1,234.50；整数不显示小数 */
export function money(amount: number | null | undefined, currency = 'CNY', opts: { compact?: boolean } = {}) {
  const v = Number(amount || 0)
  const abs = Math.abs(v)
  const digits = Number.isInteger(v) ? 0 : 2
  const body = opts.compact && abs >= 10_000
    ? `${(v / 10_000).toFixed(abs >= 100_000 ? 0 : 1)}万`
    : v.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: 2 })
  return `${currencySymbol(currency)}${body}`
}

const CYCLE_NAME: Record<Cycle, string> = { day: '天', week: '周', month: '月', year: '年' }

/** 周期文字：每月 / 每 3 个月 / 每年 */
export function cycleLabel(cycle: Cycle, count = 1) {
  if (count <= 1) return cycle === 'day' ? '每天' : `每${CYCLE_NAME[cycle]}`
  return `每 ${count} ${cycle === 'month' ? '个月' : CYCLE_NAME[cycle]}`
}

/** 短周期后缀：/月、/3月 */
export function cycleSuffix(cycle: Cycle, count = 1) {
  return `/${count > 1 ? count : ''}${CYCLE_NAME[cycle]}`
}

/** 把一个周期金额折算成「每月」 */
export function monthlyAmount(amount: number, cycle: Cycle, count = 1) {
  const n = Math.max(1, count)
  if (cycle === 'day') return (amount / n) * 30
  if (cycle === 'week') return ((amount / n) * 52) / 12
  if (cycle === 'month') return amount / n
  return amount / n / 12
}

export type SubStatus = 'late' | 'soon' | 'ok' | 'paused' | 'lifetime' | 'collect' | 'none'

export const SOON_DAYS = 7

export function subStatus(s: Pick<Subscription, 'is_active' | 'billing_type' | 'next_renewal_date'>): SubStatus {
  if (s.billing_type === 'one_time') return 'lifetime'
  if (s.billing_type === 'collect') return s.is_active ? 'collect' : 'paused'
  if (!s.is_active) return 'paused'
  const d = daysFromToday(s.next_renewal_date)
  if (d === null) return 'none'
  if (d < 0) return 'late'
  if (d <= SOON_DAYS) return 'soon'
  return 'ok'
}

export const STATUS_LABEL: Record<SubStatus, string> = {
  late: '已过期', soon: '即将续费', ok: '正常', paused: '已停用', lifetime: '买断', collect: '只收款', none: '未设日期',
}

/** 剩余天数的口语说法：今天到期 / 明天 / 3 天后 / 已过期 2 天 */
export function daysText(ymd: string | null | undefined) {
  const d = daysFromToday(ymd)
  if (d === null) return '—'
  if (d === 0) return '今天'
  if (d === 1) return '明天'
  if (d === -1) return '昨天到期'
  if (d < 0) return `已过期 ${-d} 天`
  return `${d} 天后`
}

/** 2026-12-20 → 12月20日（跨年时带年份） */
export function shortDate(ymd: string | null | undefined) {
  if (!ymd) return '—'
  try {
    const { year, month, day } = parseYMD(ymd)
    return year === new Date().getFullYear() ? `${month}月${day}日` : `${year}年${month}月${day}日`
  } catch { return ymd }
}

export function dateTime(iso: string | null | undefined) {
  if (!iso) return '—'
  const d = new Date(iso.endsWith('Z') || /[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('zh-CN', { hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/** 后端的 UTC 时间 → 本地日期 YYYY-MM-DD */
export function localDay(iso: string | null | undefined): string | null {
  if (!iso) return null
  const d = new Date(iso.endsWith('Z') || /[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`)
  if (Number.isNaN(d.getTime())) return null
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** 系统预置的分类/付款方式名是「流媒体 / Streaming」这种双语格式，界面只显示中文部分 */
export function displayName(name: string | null | undefined) {
  if (!name) return ''
  const i = name.indexOf(' / ')
  return i > 0 ? name.slice(0, i) : name
}

export function weekdayName(ymd: string) {
  const { year, month, day } = parseYMD(ymd)
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(year, month - 1, day).getDay()]
}
