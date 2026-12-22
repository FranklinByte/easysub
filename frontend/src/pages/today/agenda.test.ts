import { describe, expect, it } from 'vitest'
import type { ShareMember, Subscription } from '@/api/types'
import { agendaDays, buildAgenda } from './agenda'

const TODAY = '2026-12-22'
const sub = (p: Partial<Subscription>) => ({ id: 1, name: 'Ultra车1', is_active: true, billing_type: 'recurring', amount: 1160, currency: 'CNY', next_renewal_date: '2027-01-12', trial_end: null, cancel_by: null, ...p }) as Subscription
const mem = (p: Partial<ShareMember>) => ({ id: 1, subscription_id: 1, name: 'a', amount: 340, currency: 'CNY', is_active: true, vacant: false, next_due_date: '2027-01-12', sort: 0, amount_in_base: 340, ...p }) as ShareMember

describe('今天页时刻表', () => {
  const events = buildAgenda(
    [sub({}), sub({ id: 2, name: '英国 giffgaff', keep_action: 'sms', amount: 0, next_renewal_date: '2026-12-20' }), sub({ id: 3, name: '停用', is_active: false }), sub({ id: 4, name: '试用', next_renewal_date: null, trial_end: '2026-12-25' })],
    [mem({ id: 1 }), mem({ id: 2, name: 'b' }), mem({ id: 3, next_due_date: '2027-01-18', amount: 100, amount_in_base: 100 }), mem({ id: 4, vacant: true, next_due_date: null }), mem({ id: 5, is_active: false }), mem({ id: 6, subscription_id: 3 })],
    'CNY', TODAY)

  it('同一辆车同一天的车友合成一件事，付在收前面，停用和空位不排', () => {
    expect(events.map((e) => [e.date.slice(5), e.kind, e.sub.name, e.members.length, e.amountBase])).toEqual([
      ['12-20', 'keep', '英国 giffgaff', 0, 0], ['12-25', 'deadline', '试用', 0, 0],
      ['01-12', 'pay', 'Ultra车1', 0, 1160], ['01-12', 'collect', 'Ultra车1', 2, 680], ['01-18', 'collect', 'Ultra车1', 1, 100],
    ])
  })

  it('过期单列；范围内没有时给出最近一天', () => {
    const a = agendaDays(events)
    expect([a.late.length, a.days.map((d) => [d.date, d.events.length]), a.beyond]).toEqual([1, [['2026-12-25', 1], ['2027-01-12', 2], ['2027-01-18', 1]], false])
    const b = agendaDays(events.filter((e) => e.days > 5), 5)
    expect([b.days.map((d) => d.date), b.beyond]).toEqual([['2027-01-12'], true])
    expect(agendaDays([]).days).toEqual([])
  })
})
