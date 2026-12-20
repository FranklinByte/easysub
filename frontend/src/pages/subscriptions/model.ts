// 订阅页的纯逻辑：筛选、排序、分组、周期进度。不依赖 React，方便以后写单元测试。
import type { Category, Cycle, Subscription } from '@/api/types'
import { daysInMonth, diffDays, formatYMD, parseYMD, todayYMD } from '@/lib/billing'
import { displayName, monthlyAmount, subStatus } from '@/lib/format'

export type StatusFilter = 'all' | 'soon' | 'late' | 'ok' | 'paused' | 'lifetime'
export type SortKey = 'renewal' | 'monthly' | 'name' | 'custom'
export type SortDir = 'asc' | 'desc'
export type ViewMode = 'list' | 'grid'

export const STATUS_TABS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'soon', label: '即将续费' },
  { value: 'late', label: '已过期' },
  { value: 'ok', label: '正常' },
  { value: 'paused', label: '已停用' },
  { value: 'lifetime', label: '买断' },
]

export const SORT_OPTIONS: { value: SortKey; label: string; defaultDir: SortDir }[] = [
  { value: 'renewal', label: '下次续费', defaultDir: 'asc' },
  { value: 'monthly', label: '月均费用', defaultDir: 'desc' },
  { value: 'name', label: '名称', defaultDir: 'asc' },
  { value: 'custom', label: '自定义顺序', defaultDir: 'asc' },
]

/** 筛选下拉的取值：all 不限，none 未设置，其余是 id */
export type RefFilter = 'all' | 'none' | `${number}`

export interface Filters {
  q: string
  status: StatusFilter
  category: RefFilter
  payment: RefFilter
  bundle: RefFilter
}

export const EMPTY_FILTERS: Filters = { q: '', status: 'all', category: 'all', payment: 'all', bundle: 'all' }

export function activeFilterCount(f: Filters) {
  return (f.category !== 'all' ? 1 : 0) + (f.payment !== 'all' ? 1 : 0) + (f.bundle !== 'all' ? 1 : 0)
}

/** 状态标签页用的分组：没有日期的周期订阅算作「正常」 */
export function statusBucket(s: Subscription): Exclude<StatusFilter, 'all'> {
  const st = subStatus(s)
  return st === 'none' ? 'ok' : st
}

function matchRef(value: number | null, f: RefFilter) {
  if (f === 'all') return true
  if (f === 'none') return value == null
  return value === Number(f)
}

export function matchSearch(s: Subscription, q: string) {
  const needle = q.trim().toLowerCase()
  if (!needle) return true
  const hay = [s.name, s.plan, s.notes, s.remark, s.ipv4, s.ipv6, s.url, ...(s.family_members || [])]
  return hay.some((v) => (v || '').toLowerCase().includes(needle))
}

/** 除状态以外的筛选（标签页上的数字按这个结果统计） */
export function applyBaseFilters(list: Subscription[], f: Filters) {
  return list.filter((s) =>
    matchSearch(s, f.q) && matchRef(s.category_id, f.category) && matchRef(s.payment_method_id, f.payment) && matchRef(s.bundle_id, f.bundle))
}

export function statusCounts(list: Subscription[]): Record<StatusFilter, number> {
  const c: Record<StatusFilter, number> = { all: list.length, soon: 0, late: 0, ok: 0, paused: 0, lifetime: 0 }
  for (const s of list) c[statusBucket(s)]++
  return c
}

/** 折算成基准货币后的月均金额；买断和停用不计入 */
export function monthlyBase(s: Subscription) {
  if (s.billing_type !== 'recurring' || !s.is_active) return 0
  return monthlyAmount(s.amount_in_base ?? s.amount, s.cycle, s.cycle_count)
}

const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })

export function compareSubs(sort: SortKey, dir: SortDir) {
  const m = dir === 'asc' ? 1 : -1
  return (a: Subscription, b: Subscription): number => {
    let r = 0
    if (sort === 'renewal') {
      // 买断、停用、没日期的排在后面（不随方向翻转）
      const ra = rank(a)
      const rb = rank(b)
      if (ra !== rb) return ra - rb
      r = (a.next_renewal_date || '').localeCompare(b.next_renewal_date || '') * m
    } else if (sort === 'monthly') {
      r = (monthlyBase(a) - monthlyBase(b)) * m
      if (r === 0 && a.billing_type !== b.billing_type) r = a.billing_type === 'one_time' ? 1 : -1
    } else if (sort === 'name') {
      r = collator.compare(a.name, b.name) * m
    } else {
      r = (a.sort - b.sort) || (a.id - b.id)
    }
    return r || collator.compare(a.name, b.name) || a.id - b.id
  }
}

function rank(s: Subscription) {
  if (s.billing_type === 'one_time') return 3
  if (!s.is_active) return 2
  if (!s.next_renewal_date) return 1
  return 0
}

// ---------- 按分类分组 ----------
export const NONE_KEY = 'none'

export interface Group {
  key: string
  name: string
  icon: string | null
  items: Subscription[]
  monthly: number
}

export function catKeyOf(s: Subscription) {
  return s.category_id == null ? NONE_KEY : String(s.category_id)
}

/** 分类顺序：用户保存的顺序 → 其它分类按系统顺序 → 未分类放最后 */
export function categoryOrder(categories: Category[], saved: number[] | null | undefined): string[] {
  const all = categories.map((c) => String(c.id))
  const seen = new Set<string>()
  const out: string[] = []
  for (const id of saved || []) {
    const k = String(id)
    if (all.includes(k) && !seen.has(k)) { out.push(k); seen.add(k) }
  }
  const rest = categories
    .filter((c) => !seen.has(String(c.id)))
    .sort((a, b) => (a.sort - b.sort) || (a.id - b.id))
    .map((c) => String(c.id))
  return [...out, ...rest, NONE_KEY]
}

export function groupByCategory(items: Subscription[], categories: Category[], order: string[]): Group[] {
  const map = new Map<string, Subscription[]>()
  for (const s of items) {
    const k = catKeyOf(s)
    if (!map.has(k)) map.set(k, [])
    map.get(k)!.push(s)
  }
  const byId = new Map(categories.map((c) => [String(c.id), c]))
  const keys = [...order.filter((k) => map.has(k)), ...[...map.keys()].filter((k) => !order.includes(k))]
  return keys.map((k) => {
    const c = byId.get(k)
    const list = map.get(k)!
    return {
      key: k,
      name: k === NONE_KEY ? '未分类' : c ? displayName(c.name) : `分类 #${k}`,
      icon: c?.icon ?? null,
      items: list,
      monthly: list.reduce((n, s) => n + monthlyBase(s), 0),
    }
  })
}

// ---------- 周期进度 ----------
/** 往前推一个周期（addCycle 的反向），用来求本周期的起点 */
export function subCycle(ymd: string, cycle: Cycle, count = 1, anchorDay: number | null = null): string {
  const { year, month, day } = parseYMD(ymd)
  const n = Math.max(1, Math.trunc(Number(count)) || 1)
  if (cycle === 'day' || cycle === 'week') {
    const t = new Date(Date.UTC(year, month - 1, day) - n * (cycle === 'week' ? 7 : 1) * 86_400_000)
    return formatYMD({ year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() })
  }
  const index = month - 1 - n * (cycle === 'year' ? 12 : 1)
  const y = year + Math.floor(index / 12)
  const mo = ((index % 12) + 12) % 12 + 1
  return formatYMD({ year: y, month: mo, day: Math.min(anchorDay || day, daysInMonth(y, mo)) })
}

/** 本周期已过去的比例（0–1），买断/停用/无日期返回 null */
export function cycleProgress(s: Subscription): number | null {
  if (s.billing_type !== 'recurring' || !s.is_active || !s.next_renewal_date) return null
  try {
    const today = todayYMD()
    const prev = subCycle(s.next_renewal_date, s.cycle, s.cycle_count, s.billing_anchor_day)
    const total = diffDays(prev, s.next_renewal_date)
    if (total <= 0) return null
    return Math.min(1, Math.max(0, diffDays(prev, today) / total))
  } catch { return null }
}

/** 名称里像 VPS / 服务器 的分类 */
export function isVpsCategory(c: Category | undefined | null) {
  if (!c) return false
  const n = c.name.toLowerCase()
  return n.includes('vps') || c.name.includes('服务器') || n.includes('server')
}

// ---------- 视图偏好（存在 localStorage） ----------
export interface ViewPrefs { view: ViewMode; sort: SortKey; dir: SortDir; group: boolean }
const PREFS_KEY = 'easysub.subs.view'
export const DEFAULT_PREFS: ViewPrefs = { view: 'list', sort: 'renewal', dir: 'asc', group: false }

export function loadPrefs(): ViewPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null') as Partial<ViewPrefs> | null
    if (!raw) return DEFAULT_PREFS
    return {
      view: raw.view === 'grid' ? 'grid' : 'list',
      sort: SORT_OPTIONS.some((o) => o.value === raw.sort) ? raw.sort! : DEFAULT_PREFS.sort,
      dir: raw.dir === 'desc' ? 'desc' : 'asc',
      group: !!raw.group,
    }
  } catch { return DEFAULT_PREFS }
}

export function savePrefs(p: ViewPrefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)) } catch { /* 隐私模式下忽略 */ }
}

/** 逐个调用接口（后端没有批量接口），返回成功/失败数 */
export async function runSequential<T>(items: T[], fn: (item: T) => Promise<unknown>, onProgress?: (done: number) => void) {
  let ok = 0
  let fail = 0
  let firstError: string | null = null
  for (const it of items) {
    try { await fn(it); ok++ } catch (e) { fail++; firstError ??= e instanceof Error ? e.message : String(e) }
    onProgress?.(ok + fail)
  }
  return { ok, fail, firstError }
}
