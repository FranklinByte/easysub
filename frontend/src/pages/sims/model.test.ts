import { describe, expect, it } from 'vitest'
import type { KeepRule, Subscription } from '@/api/types'
import {
  blankSimForm, carrierCategoryId, graceLeft, keepPreview, ruleFor, simDueText, simFormFrom, simPayload, simSections, simStats, simStatus,
  validateSimForm, validityLeft,
} from './model'

const TODAY = '2026-12-20'

function sim(p: Partial<Subscription> = {}): Subscription {
  return {
    id: 1, name: '英国 giffgaff', plan: null, icon: null, url: null, notes: null, remark: null, ipv4: null, ipv6: null,
    vendor: 'giffgaff', country: 'GB', subscribed_on: null, category_id: null, payment_method_id: null, bundle_id: null,
    amount: 0.06, currency: 'GBP', billing_type: 'recurring', cycle: 'day', cycle_count: 180, billing_anchor_day: null,
    start_date: '2026-07-10', next_renewal_date: '2027-01-06', end_date: null, last_renewed_at: null, is_active: true,
    auto_renew: false, show_in_calendar: true, sort: 0, family_members: null, remind_days_before: '14,7,3,1,0',
    trial_end: null, cancel_by: null, card_last4: null, card_expiry: null, created_at: '2026-07-10T00:00:00',
    keep_action: 'sms', keep_from: 'today', grace_days: 30, phone_number: null, keep_detail: null, balance: null, balance_on: null,
    ...p,
  }
}

describe('simStatus / graceLeft / simDueText', () => {
  it('按截止日和宽限期分状态', () => {
    expect(simStatus(sim({ next_renewal_date: '2027-03-01' }), TODAY)).toBe('ok')
    expect(simStatus(sim({ next_renewal_date: '2027-01-03' }), TODAY)).toBe('soon')
    expect(simStatus(sim({ next_renewal_date: '2026-12-10' }), TODAY)).toBe('late')
    expect(simStatus(sim({ next_renewal_date: '2026-11-01' }), TODAY)).toBe('lost')
    expect(simStatus(sim({ next_renewal_date: '2026-11-01', grace_days: null }), TODAY)).toBe('late')
    expect(simStatus(sim({ is_active: false }), TODAY)).toBe('paused')
    expect(simStatus(sim({ next_renewal_date: null }), TODAY)).toBe('none')
  })

  it('永久有效的号码：没有截止日也算有效期内，不用填日期', () => {
    const forever = sim({ keep_action: 'none', next_renewal_date: null, grace_days: null })
    expect(simStatus(forever, TODAY)).toBe('forever')
    expect(simDueText(forever, TODAY)).toBe('不用保号')
    expect(simSections([forever], TODAY).map((s) => s.key)).toEqual(['ok'])
    const f = { ...blankSimForm('EUR'), country: 'AT', keep_action: 'none' as const, amount: '5', next_renewal_date: '2027-01-01' }
    expect(validateSimForm({ ...f, next_renewal_date: '' })).toEqual({})
    expect(simPayload(f, { create: true })).toMatchObject({ keep_action: 'none', next_renewal_date: null, amount: 0 })
  })

  it('宽限期剩余和文字', () => {
    expect(graceLeft(sim({ next_renewal_date: '2026-12-10' }), TODAY)).toBe(20)
    expect(graceLeft(sim({ next_renewal_date: '2027-01-10' }), TODAY)).toBeNull()
    expect(simDueText(sim({ next_renewal_date: '2026-12-10' }), TODAY)).toBe('已过期 10 天 · 宽限期还剩 20 天')
    expect(simDueText(sim({ next_renewal_date: '2026-11-20' }), TODAY)).toBe('已过期 30 天 · 今天是宽限期最后一天')
    expect(simDueText(sim({ next_renewal_date: '2026-11-15' }), TODAY)).toBe('已过宽限期 5 天，号码可能已被回收')
    expect(simDueText(sim({ next_renewal_date: '2026-12-21' }), TODAY)).toBe('明天截止')
    expect(simDueText(sim({ next_renewal_date: '2027-01-06' }), TODAY)).toBe('还剩 17 天')
  })
})

describe('keepPreview / validityLeft', () => {
  it('从操作当天起算或从原截止日顺延', () => {
    expect(keepPreview(sim(), 'today', '2026-12-20')).toBe('2027-06-18')
    expect(keepPreview(sim(), 'due', '2026-12-20')).toBe('2027-07-05')
    expect(keepPreview(sim({ next_renewal_date: null }), 'due', '2026-12-20')).toBe('2027-06-18')
    const monthly = sim({ cycle: 'month', cycle_count: 6, next_renewal_date: '2027-02-28', billing_anchor_day: 31 })
    expect(keepPreview(monthly, 'due', TODAY)).toBe('2027-08-31')
    expect(keepPreview(monthly, 'today', '2026-08-31')).toBe('2027-02-28')
  })

  it('有效期剩余比例', () => {
    expect(validityLeft(sim({ next_renewal_date: '2027-01-06' }), TODAY)).toBeCloseTo(17 / 180)
    expect(validityLeft(sim({ next_renewal_date: '2026-12-01' }), TODAY)).toBe(0)
    expect(validityLeft(sim({ next_renewal_date: null }), TODAY)).toBeNull()
  })
})

describe('列表分段和统计', () => {
  const list = [
    sim({ id: 1, name: 'A', next_renewal_date: '2027-05-01' }),
    sim({ id: 2, name: 'B', next_renewal_date: '2026-12-25', country: 'HK', amount: 50, currency: 'HKD', amount_in_base: 46, cycle: 'month', cycle_count: 6 }),
    sim({ id: 3, name: 'C', next_renewal_date: '2026-12-01' }),
    sim({ id: 4, name: 'D', next_renewal_date: '2026-10-01' }),
    sim({ id: 5, name: 'E', is_active: false }),
  ]

  it('要处理 / 有效期内 / 其它', () => {
    const sections = simSections(list, TODAY)
    expect(sections.map((s) => [s.key, s.items.map((x) => x.name)])).toEqual([
      ['todo', ['C', 'B']], ['ok', ['A']], ['rest', ['D', 'E']],
    ])
  })

  it('统计', () => {
    const st = simStats(list, 'CNY', TODAY)
    expect(st).toMatchObject({ cards: 5, countries: 2, soon: 1, late: 1, lost: 1 })
    expect(st.next?.name).toBe('B')
    // 港卡 46 元 / 6 个月 → 每年 92；英国三张在用卡每张 0.06 镑 / 180 天（当前没有汇率，按原数）
    expect(st.yearlyCost).toBeCloseTo(92 + 3 * 0.06 * (365 / 180), 1)
  })
})

describe('表单', () => {
  it('没填名称用国家 + 运营商，新建带运营商分类', () => {
    const f = { ...blankSimForm('CNY'), country: 'JP', vendor: 'povo', next_renewal_date: '2027-06-01', amount: '' }
    expect(validateSimForm(f)).toEqual({})
    const body = simPayload(f, { create: true, categoryId: 9 })
    expect(body).toMatchObject({ name: '日本 povo', amount: 0, cycle: 'day', cycle_count: 180, keep_action: 'sms', category_id: 9, auto_renew: false })
    expect(body.remind_days_before).toBe('14,7,3,1,0')
    expect(simPayload(f, { create: false })).not.toHaveProperty('category_id')
  })

  it('校验', () => {
    const e = validateSimForm({ ...blankSimForm('CNY'), cycle_count: '0', grace_days: '-1', balance: 'abc', amount: '-2' })
    expect(Object.keys(e).sort()).toEqual(['amount', 'balance', 'cycle_count', 'grace_days', 'name', 'next_renewal_date'])
  })

  it('编辑时回填', () => {
    const f = simFormFrom(sim({ balance: 3.2, grace_days: 0, remind_days_before: '7,1' }))
    expect([f.balance, f.grace_days, f.remind, f.amount]).toEqual(['3.2', '0', [7, 1], '0.06'])
  })

  it('找运营商分类', () => {
    expect(carrierCategoryId([
      { id: 1, name: '视频', icon: null, color: null, sort: 0, is_system: true },
      { id: 7, name: '电信运营商 / Carrier (SIM 保号)', icon: null, color: null, sort: 1, is_system: true },
    ])).toBe(7)
    expect(carrierCategoryId([])).toBeNull()
  })

  it('按国家和运营商找规则', () => {
    const rule = (id: number, country: string | null, vendor: string): KeepRule => ({ id, country, vendor, summary: 'x', detail: null, url: null, checked_on: null })
    const rules = [rule(1, 'DE', 'Vodafone'), rule(2, 'GB', 'Vodafone'), rule(3, null, 'Saily'), rule(4, 'GB', 'Giff Gaff')]
    expect(ruleFor(sim({ country: 'GB', vendor: 'vodafone ' }), rules)?.id).toBe(2)
    expect(ruleFor(sim(), rules)?.id).toBe(4)
    expect(ruleFor(sim({ country: null, vendor: 'saily' }), rules)?.id).toBe(3)
    expect(ruleFor(sim({ country: 'NL', vendor: 'Vodafone' }), rules)).toBeUndefined()
    expect(ruleFor(sim({ vendor: null }), [rule(5, 'GB', '')])).toBeUndefined()
  })
})
