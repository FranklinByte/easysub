import { describe, expect, it } from 'vitest'
import type { Category, Subscription } from '@/api/types'
import { addCycle, todayYMD } from '@/lib/billing'
import { parseCsv } from './csv'
import { autoNext, parseRemind, toPayload, blankForm, validate } from './formModel'
import { applyBaseFilters, categoryOrder, compareSubs, EMPTY_FILTERS, groupByCategory, NONE_KEY, statusCounts, subCycle } from './model'

function sub(p: Partial<Subscription>): Subscription {
  return {
    id: 1, name: 'x', plan: null, icon: null, url: null, notes: null, remark: null, ipv4: null, ipv6: null,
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
    const e = validate({ ...blankForm('USD'), name: ' ', card_last4: '12', card_expiry: '13/27' })
    expect(Object.keys(e).sort()).toEqual(['card_expiry', 'card_last4', 'name'])
  })
})

describe('parseCsv', () => {
  it('handles BOM, quotes and CRLF', () => {
    const rows = parseCsv('\uFEFFname,remind\r\n"A, Inc","7,3,1"\r\n"Say ""hi""",\r\n\r\n')
    expect(rows).toEqual([['name', 'remind'], ['A, Inc', '7,3,1'], ['Say "hi"', '']])
  })
})
