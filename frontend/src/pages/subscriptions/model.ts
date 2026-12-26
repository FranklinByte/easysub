// 订阅页的纯逻辑：筛选、排序、分组、周期进度。不依赖 React，方便以后写单元测试。
import type { Category, Cycle, Subscription } from '@/api/types'
import { daysInMonth, diffDays, formatYMD, parseYMD, todayYMD } from '@/lib/billing'
import { COUNTRIES, countryName, isKnownCountry, type Country } from '@/lib/countries'
import { displayName, monthlyAmount, subStatus } from '@/lib/format'

export type StatusFilter = 'all' | 'soon' | 'late' | 'ok' | 'paused' | 'lifetime'
export type KindFilter = 'all' | 'service' | 'sim' | 'collect'
export type SortKey = 'renewal' | 'monthly' | 'name' | 'vendor' | 'custom'
export type SortDir = 'asc' | 'desc'
export type ViewMode = 'list' | 'grid'

export const KIND_TABS: { value: KindFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'service', label: '订阅与服务器' },
  { value: 'sim', label: '保号卡' },
  { value: 'collect', label: '只收款' },
]

export function kindOf(s: Pick<Subscription, 'keep_action' | 'billing_type'>): Exclude<KindFilter, 'all'> {
  if (s.keep_action) return 'sim'
  if (s.billing_type === 'collect') return 'collect'
  return 'service'
}

export function kindCounts(list: Subscription[]): Record<KindFilter, number> {
  const c: Record<KindFilter, number> = { all: list.length, service: 0, sim: 0, collect: 0 }
  for (const s of list) c[kindOf(s)]++
  return c
}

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
  { value: 'vendor', label: '商家', defaultDir: 'asc' },
  { value: 'custom', label: '自定义顺序', defaultDir: 'asc' },
]

const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })

/** 筛选下拉的取值：all 不限，none 未设置，其余是 id */
export type RefFilter = 'all' | 'none' | `${number}`
/** 商家 / 国家筛选的取值：all 不限，none 未填，其余是 `=` 加归一化后的值（见 vendorKey / countryKey） */
export type TextFilter = 'all' | 'none' | `=${string}`

export interface Filters {
  q: string
  kind?: KindFilter
  status: StatusFilter
  category: RefFilter
  payment: RefFilter
  bundle: RefFilter
  vendor: TextFilter
  country: TextFilter
}

export const EMPTY_FILTERS: Filters = { q: '', kind: 'all', status: 'all', category: 'all', payment: 'all', bundle: 'all', vendor: 'all', country: 'all' }

/** 下拉筛选（分类、付款方式、组合、商家、国家）里有几个生效 */
export function activeFilterCount(f: Filters) {
  return [f.category, f.payment, f.bundle, f.vendor, f.country].filter((v) => v !== 'all').length
}

/** 清掉所有下拉筛选，保留搜索词和状态 */
export function clearDropdownFilters(f: Filters): Filters {
  return { ...f, category: 'all', payment: 'all', bundle: 'all', vendor: 'all', country: 'all' }
}

// ---------- 商家、国家/地区 ----------
const NAME_TO_CODE = new Map(COUNTRIES.map((c) => [c.name, c.code]))

/** 整理要保存的国家/地区：列表里的代码转大写，正好是列表里的中文名也换成代码，其它自填文字去掉首尾空格原样保存 */
export function normalizeCountry(v: string | null | undefined): string | null {
  const t = (v || '').trim()
  if (!t) return null
  if (isKnownCountry(t)) return t.toUpperCase()
  return NAME_TO_CODE.get(t) ?? t
}

/** 商家的比较键：去空格、不分大小写（「vultr」和「Vultr 」算同一个商家） */
export function vendorKey(v: string | null | undefined): string | null {
  const t = (v || '').trim().replace(/\s+/g, ' ')
  return t ? t.toLowerCase() : null
}

/** 国家/地区的比较键：列表里的是两位大写代码（填中文名也认），自填文字不分大小写 */
export function countryKey(v: string | null | undefined): string | null {
  const n = normalizeCountry(v)
  if (!n) return null
  return isKnownCountry(n) ? n.toUpperCase() : n.toLowerCase()
}

/** 比较键 → 筛选值（空 → none） */
export function textValue(key: string | null): Exclude<TextFilter, 'all'> {
  return key == null ? 'none' : `=${key}`
}

/** 分类 / 付款方式 / 组合 id → 筛选值（空 → none） */
export function refValue(id: number | null): Exclude<RefFilter, 'all'> {
  return id == null ? 'none' : `${id}`
}

export interface TextOption {
  /** 比较键（vendorKey / countryKey） */
  key: string
  /** 显示用的值：商家是最常用的写法；国家是两位代码或自填文字（交给 CountryTag / countryName 显示） */
  label: string
}

/** 用到的商家，按名称排序；大小写不同的写法合并成一项，显示用得最多的写法 */
export function vendorOptions(list: Subscription[]): TextOption[] {
  const spellings = new Map<string, Map<string, number>>()
  for (const s of list) {
    const k = vendorKey(s.vendor)
    if (!k) continue
    const spell = s.vendor!.trim().replace(/\s+/g, ' ')
    const m = spellings.get(k) ?? new Map<string, number>()
    m.set(spell, (m.get(spell) ?? 0) + 1)
    spellings.set(k, m)
  }
  return [...spellings].map(([key, m]) => {
    let label = ''
    let best = 0
    for (const [spell, n] of m) if (n > best) { label = spell; best = n }
    return { key, label }
  }).sort((a, b) => collator.compare(a.label, b.label) || a.key.localeCompare(b.key))
}

/** 用到的国家/地区：列表里的按 COUNTRIES 的顺序（常见的在前），自填的排在后面按名称排序 */
export function countryOptions(list: Subscription[]): TextOption[] {
  const known = new Set<string>()
  const custom = new Map<string, string>()
  for (const s of list) {
    const k = countryKey(s.country)
    if (!k) continue
    if (isKnownCountry(k)) known.add(k)
    else if (!custom.has(k)) custom.set(k, normalizeCountry(s.country)!)
  }
  return [
    ...COUNTRIES.filter((c) => known.has(c.code)).map((c) => ({ key: c.code, label: c.code })),
    ...[...custom].map(([key, label]) => ({ key, label })).sort((a, b) => collator.compare(a.label, b.label)),
  ]
}

/** 国家/地区选择器的搜索：代码或中文名，完全一致的排最前，其次是开头一致的，再次是包含的 */
export function filterCountries(query: string): Country[] {
  const raw = query.trim()
  const q = raw.toLowerCase()
  if (!q) return COUNTRIES
  const exact: Country[] = []
  const prefix: Country[] = []
  const rest: Country[] = []
  for (const c of COUNTRIES) {
    const code = c.code.toLowerCase()
    if (code === q || c.name === raw) exact.push(c)
    else if (code.startsWith(q) || c.name.startsWith(raw)) prefix.push(c)
    else if (c.name.includes(raw)) rest.push(c)
  }
  return [...exact, ...prefix, ...rest]
}

/** 下拉框里国家选项的文字：日本 JP / 自填文字 */
export function countryOptionText(label: string) {
  return isKnownCountry(label) ? `${countryName(label)} ${label.toUpperCase()}` : label
}

/** 按筛选值统计数量（筛选下拉里显示的数字） */
export function countBy(list: Subscription[], valueOf: (s: Subscription) => string): Map<string, number> {
  const m = new Map<string, number>()
  for (const s of list) {
    const k = valueOf(s)
    m.set(k, (m.get(k) ?? 0) + 1)
  }
  return m
}

/** 状态标签页用的分组：没有日期的周期订阅算作「正常」 */
export function statusBucket(s: Subscription): Exclude<StatusFilter, 'all'> {
  const st = subStatus(s)
  return st === 'none' || st === 'collect' ? 'ok' : st  // 只收款的项目归在「正常」里
}

function matchRef(value: number | null, f: RefFilter) {
  if (f === 'all') return true
  if (f === 'none') return value == null
  return value === Number(f)
}

function matchText(key: string | null, f: TextFilter) {
  return f === 'all' || f === textValue(key)
}

/** 搜索：名称、套餐、备注、IP、网址、家庭成员、商家、国家/地区（代码或中文名） */
export function matchSearch(s: Subscription, q: string) {
  const needle = q.trim().toLowerCase()
  if (!needle) return true
  const hay = [s.name, s.plan, s.notes, s.remark, s.ipv4, s.ipv6, s.url, s.vendor, s.country, countryName(normalizeCountry(s.country)), ...(s.family_members || [])]
  return hay.some((v) => (v || '').toLowerCase().includes(needle))
}

/** 除状态以外的筛选（标签页上的数字按这个结果统计） */
export function applyBaseFilters(list: Subscription[], f: Filters) {
  const kind = f.kind || 'all'
  return list.filter((s) =>
    (kind === 'all' || kindOf(s) === kind) &&
    matchSearch(s, f.q) && matchRef(s.category_id, f.category) && matchRef(s.payment_method_id, f.payment) && matchRef(s.bundle_id, f.bundle) &&
    matchText(vendorKey(s.vendor), f.vendor) && matchText(countryKey(s.country), f.country))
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
    } else if (sort === 'vendor') {
      // 没填商家的排在后面（不随方向翻转），同一商家内按名称
      const va = vendorKey(a.vendor)
      const vb = vendorKey(b.vendor)
      if (!va !== !vb) return va ? -1 : 1
      if (va && vb) r = collator.compare(va, vb) * m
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

/** 按商家分组：商家按名称排序，没填商家的放最后；组内保持传入的顺序 */
export function groupByVendor(items: Subscription[]): Group[] {
  const map = new Map<string, Subscription[]>()
  for (const s of items) {
    const k = vendorKey(s.vendor)
    const gk = k == null ? NONE_KEY : `v:${k}`
    if (!map.has(gk)) map.set(gk, [])
    map.get(gk)!.push(s)
  }
  const groups: Group[] = vendorOptions(items).map((o) => {
    const list = map.get(`v:${o.key}`)!
    return { key: `v:${o.key}`, name: o.label, icon: null, items: list, monthly: list.reduce((n, s) => n + monthlyBase(s), 0) }
  })
  const none = map.get(NONE_KEY)
  if (none) groups.push({ key: NONE_KEY, name: '未填商家', icon: null, items: none, monthly: none.reduce((n, s) => n + monthlyBase(s), 0) })
  return groups
}

/** 订阅了多久：12 天 / 5 个月 / 1 年 3 个月；日期在未来或无效时返回 null */
export function subscribedAge(ymd: string | null | undefined, today = todayYMD()): string | null {
  if (!ymd) return null
  try {
    const a = parseYMD(ymd)
    const b = parseYMD(today)
    const days = diffDays(ymd, today)
    if (days < 0) return null
    const months = (b.year - a.year) * 12 + (b.month - a.month) - (b.day < a.day ? 1 : 0)
    if (months < 1) return days === 0 ? '今天' : `${days} 天`
    if (months < 12) return `${months} 个月`
    const y = Math.floor(months / 12)
    const rest = months % 12
    return rest ? `${y} 年 ${rest} 个月` : `${y} 年`
  } catch { return null }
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

/** 多半要自己手动续费的分类：服务器、域名、电信运营商。这类默认「手动」，忘了续会一直提醒 */
export function isManualCategory(c: Category | undefined | null) {
  return !!c && (isVpsCategory(c) || /域名|domain|运营商|carrier/i.test(c.name))
}

/** 名称里像 VPS / 服务器 的分类 */
export function isVpsCategory(c: Category | undefined | null) {
  if (!c) return false
  const n = c.name.toLowerCase()
  return n.includes('vps') || c.name.includes('服务器') || n.includes('server')
}

// ---------- 视图偏好（存在 localStorage） ----------
export type GroupBy = 'none' | 'category' | 'vendor'
export interface ViewPrefs { view: ViewMode; sort: SortKey; dir: SortDir; group: GroupBy }
const PREFS_KEY = 'easysub.subs.view'
export const DEFAULT_PREFS: ViewPrefs = { view: 'list', sort: 'renewal', dir: 'asc', group: 'none' }

/** 解析存下来的偏好；旧版本的 group 是布尔值（true = 按分类分组） */
export function parsePrefs(raw: unknown): ViewPrefs {
  if (!raw || typeof raw !== 'object') return DEFAULT_PREFS
  const r = raw as Record<string, unknown>
  return {
    view: r.view === 'grid' ? 'grid' : 'list',
    sort: SORT_OPTIONS.some((o) => o.value === r.sort) ? r.sort as SortKey : DEFAULT_PREFS.sort,
    dir: r.dir === 'desc' ? 'desc' : 'asc',
    group: r.group === true || r.group === 'category' ? 'category' : r.group === 'vendor' ? 'vendor' : 'none',
  }
}

/** 实际的分组方式：自定义顺序时始终按分类分组（只能在分类内调整顺序） */
export function effectiveGroup(p: ViewPrefs): Exclude<GroupBy, 'none'> | null {
  if (p.sort === 'custom') return 'category'
  return p.group === 'none' ? null : p.group
}

export function loadPrefs(): ViewPrefs {
  try {
    return parsePrefs(JSON.parse(localStorage.getItem(PREFS_KEY) || 'null'))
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
