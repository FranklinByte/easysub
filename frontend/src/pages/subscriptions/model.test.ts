import { describe, expect, it } from 'vitest'
import type { Category, Subscription } from '@/api/types'
import { addCycle, todayYMD } from '@/lib/billing'
import { parseCsv } from './csv'
import { autoNext, formFromSub, parseRemind, toPayload, blankForm, validate } from './formModel'
import {
  activeFilterCount, applyBaseFilters, categoryOrder, clearDropdownFilters, compareSubs, countBy, countryKey, countryOptions, effectiveGroup, EMPTY_FILTERS,
  filterCountries, groupByCategory, groupByVendor, kindCounts, kindOf, NONE_KEY, normalizeCountry, parsePrefs, statusCounts, subCycle, subscribedAge,
  textValue, vendorKey, vendorOptions,
} from './model'

function sub(p: Partial<Subscription>): Subscription {
  return {
    id: 1, name: 'x', plan: null, icon: null, url: null, notes: null, remark: null, ipv4: null, ipv6: null, vendor: null, country: null, subscribed_on: null,
    category_id: null, payment_method_id: null, bundle_id: null, amount: 10, currency: 'CNY', billing_type: 'recurring',
    cycle: 'month', cycle_count: 1, billing_anchor_day: null, start_date: '2026-01-01', next_renewal_date: addCycle(todayYMD(), 'day', 30),
    end_date: null, last_renewed_at: null, is_active: true, auto_renew: true, show_in_calendar: true, sort: 0, family_members: null,
    remind_days_before: '7,3,1', trial_end: null, cancel_by: null, card_last4: null, card_expiry: null, created_at: '2026-01-01T00:00:00',
    amount_in_base: 10, ...p,
  }
}

describe('subCycle', () => {
  it('is the inverse of addCycle, keeping month-end anchors', () => {
    expect(subCycle('2026-03-31', 'month', 1, 31)).toBe('2026-02-28')
    expect(subCycle('2026-02-28', 'month', 1, 31)).toBe('2026-01-31')
    expect(subCycle('2027-01-15', 'year', 1)).toBe('2026-01-15')
    expect(subCycle('2026-03-02', 'day', 3)).toBe('2026-02-27')
    expect(subCycle('2027-01-04', 'week', 1)).toBe('2026-12-28')
    expect(subCycle('2026-01-10', 'month', 3)).toBe('2025-10-10')
  })
})

describe('filters and sorting', () => {
  const list = [
    sub({ id: 1, name: 'Vultr', ipv4: '198.51.100.7', category_id: 4, amount_in_base: 24 }),
    sub({ id: 2, name: 'Netflix', category_id: 1, amount_in_base: 72, next_renewal_date: addCycle(todayYMD(), 'day', 2) }),
    sub({ id: 3, name: 'Typora', billing_type: 'one_time', next_renewal_date: null }),
    sub({ id: 4, name: '暂停的', is_active: false }),
    sub({ id: 5, name: '过期的', next_renewal_date: '2020-01-01', cycle: 'year', amount_in_base: 120 }),
  ]
  it('searches IPs and names', () => {
    expect(applyBaseFilters(list, { ...EMPTY_FILTERS, q: '198.51' }).map((s) => s.id)).toEqual([1])
    expect(applyBaseFilters(list, { ...EMPTY_FILTERS, category: 'none' }).map((s) => s.id)).toEqual([3, 4, 5])
  })
  it('counts statuses', () => {
    expect(statusCounts(list)).toEqual({ all: 5, soon: 1, late: 1, ok: 1, paused: 1, lifetime: 1 })
  })
  it('sorts by renewal with one-time and paused last', () => {
    expect([...list].sort(compareSubs('renewal', 'asc')).map((s) => s.id)).toEqual([5, 2, 1, 4, 3])
  })
  it('sorts by monthly cost', () => {
    expect([...list].sort(compareSubs('monthly', 'desc')).map((s) => s.id)).toEqual([2, 1, 5, 4, 3])
  })
  it('filters and counts by kind (service / sim / collect)', () => {
    const mixed = [
      sub({ id: 1, name: 'VPS' }),
      sub({ id: 2, name: '英国 VOXI', keep_action: 'sms' }),
      sub({ id: 3, name: '朋友上网费', billing_type: 'collect', amount: 0, next_renewal_date: null }),
    ]
    expect(mixed.map(kindOf)).toEqual(['service', 'sim', 'collect'])
    expect(kindCounts(mixed)).toEqual({ all: 3, service: 1, sim: 1, collect: 1 })
    expect(applyBaseFilters(mixed, { ...EMPTY_FILTERS, kind: 'service' }).map((s) => s.id)).toEqual([1])
    expect(applyBaseFilters(mixed, { ...EMPTY_FILTERS, kind: 'sim' }).map((s) => s.id)).toEqual([2])
    expect(applyBaseFilters(mixed, { ...EMPTY_FILTERS, kind: 'collect' }).map((s) => s.id)).toEqual([3])
  })
})

describe('vendor and country', () => {
  const list = [
    sub({ id: 1, name: 'Vultr 东京', vendor: 'Vultr', country: 'JP' }),
    sub({ id: 2, name: 'Vultr 洛杉矶', vendor: ' vultr ', country: 'us' }),
    sub({ id: 3, name: '搬瓦工', vendor: '搬瓦工', country: '美国' }),
    sub({ id: 4, name: 'Hetzner', vendor: 'Hetzner', country: 'DE' }),
    sub({ id: 5, name: '迪拜小鸡', vendor: null, country: '迪拜' }),
    sub({ id: 6, name: 'Netflix' }),
  ]
  const ids = (l: { id: number }[]) => l.map((s) => s.id)

  it('normalizes countries: codes upper-cased, known Chinese names become codes, free text kept', () => {
    expect(normalizeCountry(' jp ')).toBe('JP')
    expect(normalizeCountry('美国')).toBe('US')
    expect(normalizeCountry('迪拜')).toBe('迪拜')
    expect(normalizeCountry('  ')).toBeNull()
    expect(normalizeCountry(null)).toBeNull()
    expect(countryKey('Mars Base')).toBe('mars base')
    expect(vendorKey('  Vultr   Inc ')).toBe('vultr inc')
    expect(vendorKey('')).toBeNull()
  })

  it('searches vendor, country code and Chinese country name', () => {
    const q = (text: string) => ids(applyBaseFilters(list, { ...EMPTY_FILTERS, q: text }))
    expect(q('vultr')).toEqual([1, 2])
    expect(q('hetz')).toEqual([4])
    expect(q('日本')).toEqual([1])
    expect(q('jp')).toEqual([1])
    expect(q('美国')).toEqual([2, 3])
    expect(q('迪拜')).toEqual([5])
  })

  it('filters by vendor (case and spacing ignored) and by country', () => {
    const f = (patch: Partial<typeof EMPTY_FILTERS>) => ids(applyBaseFilters(list, { ...EMPTY_FILTERS, ...patch }))
    expect(f({ vendor: textValue(vendorKey('VULTR')) })).toEqual([1, 2])
    expect(f({ vendor: 'none' })).toEqual([5, 6])
    expect(f({ country: '=US' })).toEqual([2, 3])
    expect(f({ country: textValue(countryKey('迪拜')) })).toEqual([5])
    expect(f({ country: 'none' })).toEqual([6])
    expect(f({ vendor: '=vultr', country: '=JP' })).toEqual([1])
    expect(activeFilterCount({ ...EMPTY_FILTERS, vendor: '=vultr', country: '=JP' })).toBe(2)
    expect(clearDropdownFilters({ ...EMPTY_FILTERS, q: 'x', vendor: '=vultr', category: '3' })).toEqual({ ...EMPTY_FILTERS, q: 'x' })
  })

  it('lists only vendors and countries in use, merging spellings', () => {
    expect(vendorOptions(list).map((o) => o.label)).toEqual(['搬瓦工', 'Hetzner', 'Vultr'])
    expect(vendorOptions(list).find((o) => o.key === 'vultr')?.label).toBe('Vultr')
    // 列表里的按 COUNTRIES 顺序（US 在 JP 前），自填的在后
    expect(countryOptions(list)).toEqual([{ key: 'US', label: 'US' }, { key: 'JP', label: 'JP' }, { key: 'DE', label: 'DE' }, { key: '迪拜', label: '迪拜' }])
    const counts = countBy(list, (s) => textValue(countryKey(s.country)))
    expect(counts.get('=US')).toBe(2)
    expect(counts.get('none')).toBe(1)
  })

  it('sorts by vendor with blanks last in both directions', () => {
    // 中文按拼音和英文混排：搬(b) < Hetzner(h) < Vultr(v)；同一商家内按名称；没填商家的（迪拜小鸡、Netflix）始终在最后
    expect(ids([...list].sort(compareSubs('vendor', 'asc')))).toEqual([3, 4, 1, 2, 5, 6])
    expect(ids([...list].sort(compareSubs('vendor', 'desc')))).toEqual([1, 2, 4, 3, 5, 6])
  })

  it('groups by vendor, blank vendor last', () => {
    const groups = groupByVendor(list)
    expect(groups.at(-1)).toMatchObject({ key: NONE_KEY, name: '未填商家' })
    expect(ids(groups.at(-1)!.items)).toEqual([5, 6])
    expect(ids(groups.find((g) => g.name === 'Vultr')!.items)).toEqual([1, 2])
    expect(groups).toHaveLength(4)
  })

  it('searches the country picker by code or name, exact match first', () => {
    expect(filterCountries('jp').map((c) => c.code)).toEqual(['JP'])
    expect(filterCountries('日本')[0].code).toBe('JP')
    // 没有完全一致的，代码开头一致的按 COUNTRIES 顺序
    expect(filterCountries('a').map((c) => c.code).slice(0, 3)).toEqual(['AU', 'AE', 'AT'])
    expect(filterCountries('香')[0].code).toBe('HK')
    expect(filterCountries('').length).toBeGreaterThan(40)
    expect(filterCountries('火星')).toEqual([])
  })
})

describe('view prefs', () => {
  it('migrates the old boolean group flag', () => {
    expect(parsePrefs({ view: 'grid', sort: 'name', dir: 'desc', group: true })).toEqual({ view: 'grid', sort: 'name', dir: 'desc', group: 'category' })
    expect(parsePrefs({ group: false }).group).toBe('none')
    expect(parsePrefs({ sort: 'vendor', group: 'vendor' })).toMatchObject({ sort: 'vendor', group: 'vendor' })
    expect(parsePrefs({ sort: 'bogus' }).sort).toBe('renewal')
    expect(parsePrefs(null).group).toBe('none')
  })
  it('always groups by category in custom order', () => {
    expect(effectiveGroup({ ...parsePrefs(null), sort: 'custom', group: 'vendor' })).toBe('category')
    expect(effectiveGroup({ ...parsePrefs(null), group: 'vendor' })).toBe('vendor')
    expect(effectiveGroup(parsePrefs(null))).toBeNull()
  })
})

describe('subscribedAge', () => {
  it('describes how long ago the subscription started', () => {
    expect(subscribedAge('2026-12-20', '2026-12-20')).toBe('今天')
    expect(subscribedAge('2026-12-08', '2026-12-20')).toBe('12 天')
    expect(subscribedAge('2026-07-01', '2026-12-20')).toBe('5 个月')
    expect(subscribedAge('2026-07-21', '2026-12-20')).toBe('4 个月')
    expect(subscribedAge('2025-12-20', '2026-12-20')).toBe('1 年')
    expect(subscribedAge('2024-09-01', '2026-12-20')).toBe('2 年 3 个月')
    expect(subscribedAge('2027-01-01', '2026-12-20')).toBeNull()
    expect(subscribedAge(null)).toBeNull()
  })
})

describe('category grouping', () => {
  const cats: Category[] = [
    { id: 1, name: '流媒体 / Streaming', icon: '📺', color: null, sort: 0, is_system: true },
    { id: 4, name: 'VPS / 服务器', icon: '🖥️', color: null, sort: 3, is_system: true },
  ]
  it('uses saved order, then system order, uncategorized last', () => {
    expect(categoryOrder(cats, [4])).toEqual(['4', '1', NONE_KEY])
    expect(categoryOrder(cats, null)).toEqual(['1', '4', NONE_KEY])
    const groups = groupByCategory([sub({ id: 1 }), sub({ id: 2, category_id: 4 })], cats, categoryOrder(cats, null))
    expect(groups.map((g) => [g.key, g.name])).toEqual([['4', 'VPS'], [NONE_KEY, '未分类']])
  })
})

describe('form helpers', () => {
  it('parses remind days', () => {
    expect(parseRemind('7, 3,1,abc,3,0')).toEqual([7, 3, 1, 0])
  })
  it('auto-calculates the next renewal on or after today', () => {
    const today = todayYMD()
    const next = autoNext('2020-01-31', 'month', 1)
    expect(next >= today).toBe(true)
    const future = addCycle(today, 'day', 10)
    expect(autoNext(future, 'month', 1)).toBe(addCycle(future, 'month', 1))
  })
  it('builds a clean payload', () => {
    const f = { ...blankForm('USD'), name: '  Test ', amount: '12.345', url: 'example.com', remind_days: [1, 7], family_members: [] }
    const p = toPayload(f, 'create')
    expect(p.name).toBe('Test')
    expect(p.amount).toBe(12.35)
    expect(p.url).toBe('https://example.com')
    expect(p.remind_days_before).toBe('7,1')
    expect(p.family_members).toBeNull()
    expect(p.plan).toBeNull()
    expect(typeof p.billing_anchor_day).toBe('number')
    const one = toPayload({ ...f, billing_type: 'one_time' }, 'edit')
    expect(one.next_renewal_date).toBeNull()
    expect(one.auto_renew).toBe(false)
    expect('billing_anchor_day' in one).toBe(false)
  })
  it('validates required fields and card formats', () => {
    const e = validate({ ...blankForm('USD'), name: ' ', card_last4: '12', card_expiry: '13/27', subscribed_on: '2026-13-01' })
    expect(Object.keys(e).sort()).toEqual(['card_expiry', 'card_last4', 'name', 'subscribed_on'])
  })
  it('carries vendor, country and subscribed_on through create, edit and duplicate', () => {
    const create = toPayload({ ...blankForm('USD'), name: 'VPS', vendor: '  Vultr ', country: '日本', subscribed_on: '2026-03-01' }, 'create')
    expect([create.vendor, create.country, create.subscribed_on]).toEqual(['Vultr', 'JP', '2026-03-01'])
    const s = sub({ id: 9, name: '母号', vendor: 'OpenAI', country: '火星', subscribed_on: '2026-07-01' })
    const form = formFromSub(s)
    expect([form.vendor, form.country, form.subscribed_on]).toEqual(['OpenAI', '火星', '2026-07-01'])
    const edit = toPayload(form, 'edit')
    expect([edit.vendor, edit.country, edit.subscribed_on]).toEqual(['OpenAI', '火星', '2026-07-01'])
    // 复制 = formFromSub 之后改个名字，三个字段跟着带过去
    const dup = toPayload({ ...form, name: '母号 副本' }, 'create')
    expect([dup.vendor, dup.country, dup.subscribed_on]).toEqual(['OpenAI', '火星', '2026-07-01'])
    // 清空后发 null（后端据此清除）
    const cleared = toPayload({ ...form, vendor: ' ', country: '', subscribed_on: '' }, 'edit')
    expect(cleared).toMatchObject({ vendor: null, country: null, subscribed_on: null })
    expect('vendor' in cleared && 'country' in cleared && 'subscribed_on' in cleared).toBe(true)
  })
})

describe('parseCsv', () => {
  it('handles BOM, quotes and CRLF', () => {
    const rows = parseCsv('\uFEFFname,remind\r\n"A, Inc","7,3,1"\r\n"Say ""hi""",\r\n\r\n')
    expect(rows).toEqual([['name', 'remind'], ['A, Inc', '7,3,1'], ['Say "hi"', '']])
  })
})
