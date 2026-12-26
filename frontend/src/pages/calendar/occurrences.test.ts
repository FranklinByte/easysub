import { describe, expect, it } from 'vitest'
import type { ShareMember, Subscription } from '@/api/types'
import { isBilling, isKeepOcc, memberOccurrencesBetween, mergeOccurrences, occTone, occurrencesBetween } from './occurrences'

const TODAY = '2026-12-20'

function sub(over: Partial<Subscription> = {}): Subscription {
  return {
    id: 1, name: '母号', plan: null, icon: null, url: null, notes: null, remark: null, ipv4: null, ipv6: null,
    vendor: null, country: null, subscribed_on: null, category_id: null, payment_method_id: null, bundle_id: null,
    amount: 150, currency: 'CNY', billing_type: 'recurring', cycle: 'month', cycle_count: 1, billing_anchor_day: 22,
    start_date: '2026-01-22', next_renewal_date: '2026-12-22', end_date: null, last_renewed_at: null,
    is_active: true, auto_renew: true, show_in_calendar: true, sort: 0, family_members: null, remind_days_before: '7,3,1',
    trial_end: null, cancel_by: null, card_last4: null, card_expiry: null, created_at: '2026-01-01T00:00:00', amount_in_base: 150,
    ...over,
  }
}

function member(over: Partial<ShareMember> = {}): ShareMember {
  return {
    id: 1, subscription_id: 1, name: '老张', contact: null, amount: 200, currency: 'CNY', cycle: 'month', cycle_count: 1,
    next_due_date: '2026-12-22', billing_anchor_day: 22, joined_on: null, remind_days_before: '3,1,0', is_active: true, vacant: false,
    notes: null, sort: 0, created_at: '2026-12-01T00:00:00', amount_in_base: 200, total_paid_in_base: 0, payment_count: 0, last_paid_on: null,
    ...over,
  }
}

describe('收车费事项', () => {
  const subs = [sub()]
  const members = [
    member({ id: 1, next_due_date: '2026-12-22' }),
    member({ id: 2, name: '已下车', is_active: false, next_due_date: '2026-12-23' }),
    member({ id: 3, name: '下个月', next_due_date: '2027-01-05' }),
    member({ id: 4, name: '没日期', next_due_date: null }),
    member({ id: 5, name: '母号已删', subscription_id: 99, next_due_date: '2026-12-24' }),
  ]

  it('只取范围内、在车、有母号的车友的下次缴费日', () => {
    const list = memberOccurrencesBetween(members, subs, '2026-12-01', '2026-12-31', 'CNY')
    expect(list.map((o) => o.member?.name)).toEqual(['老张'])
    expect(list[0]).toMatchObject({ kind: 'collect', date: '2026-12-22', amount: 200, sub: { id: 1 } })
  })

  it('有自己的颜色分组，不算续费', () => {
    const [o] = memberOccurrencesBetween(members, subs, '2026-12-22', '2026-12-22', 'CNY')
    expect(occTone(o, TODAY)).toBe('collect')
    expect(isBilling(o)).toBe(false)
  })

  it('同一天里排在续费后面', () => {
    const renewals = occurrencesBetween(subs, '2026-12-22', '2026-12-22', { base: 'CNY', today: TODAY })
    const merged = mergeOccurrences(renewals, memberOccurrencesBetween(members, subs, '2026-12-22', '2026-12-22', 'CNY'))
    expect(merged.map((o) => o.kind)).toEqual(['due', 'collect'])
    expect(mergeOccurrences(renewals, [])).toBe(renewals)
  })
})

describe('保号卡事项', () => {
  it('正常待保号的手机卡归为 keep 分组并可被识别', () => {
    const sim = sub({ id: 9, name: '英国 VOXI', keep_action: 'sms', next_renewal_date: '2027-01-15' })
    const [o] = occurrencesBetween([sim], '2027-01-01', '2027-01-31', { base: 'CNY', today: TODAY })
    expect(isKeepOcc(o)).toBe(true)
    expect(occTone(o, TODAY)).toBe('keep')
  })

  it('已过期或临期的保号卡保留紧急状态色', () => {
    const lateSim = sub({ id: 10, name: '德国 Vodafone', keep_action: 'sms', next_renewal_date: '2026-12-10' })
    const [o] = occurrencesBetween([lateSim], '2026-12-01', '2026-12-31', { base: 'CNY', today: TODAY })
    expect(isKeepOcc(o)).toBe(true)
    expect(occTone(o, TODAY)).toBe('late')
  })
})
