import { describe, expect, it } from 'vitest'
import type { ShareMember, SharePayment, Subscription } from '@/api/types'
import {
  blankMemberForm, buildFleets, carpoolStats, deleteRestoresDue, dunText, fleetCandidates, formatRemind, fullDate, isPending, latestPayment,
  memberMonthly, memberPayload, memberStatus, monthDay, parseRemind, payPreview, pendingMembers, sinceText, subMonthlyCost, validateMemberForm,
} from './model'

const TODAY = '2026-12-20'

function sub(over: Partial<Subscription> = {}): Subscription {
  return {
    id: 1, name: '母号', plan: null, icon: null, url: null, notes: null, remark: null, ipv4: null, ipv6: null,
    vendor: null, country: null, subscribed_on: null,
    category_id: null, payment_method_id: null, bundle_id: null,
    amount: 150, currency: 'CNY', billing_type: 'recurring', cycle: 'month', cycle_count: 1, billing_anchor_day: null,
    start_date: '2026-01-01', next_renewal_date: '2026-12-28', end_date: null, last_renewed_at: null,
    is_active: true, auto_renew: true, show_in_calendar: true, sort: 0, family_members: null, remind_days_before: '7,3,1',
    trial_end: null, cancel_by: null, card_last4: null, card_expiry: null, created_at: '2026-01-01T00:00:00',
    amount_in_base: 150, member_count: 0,
    ...over,
  }
}

function member(over: Partial<ShareMember> = {}): ShareMember {
  return {
    id: 1, subscription_id: 1, name: '老张', contact: null, amount: 200, currency: 'CNY', cycle: 'month', cycle_count: 1,
    next_due_date: '2027-01-10', billing_anchor_day: 10, joined_on: null, remind_days_before: '3,1,0', is_active: true, vacant: false,
    notes: null, sort: 0, created_at: '2026-12-01T00:00:00', amount_in_base: 200, total_paid_in_base: 0, payment_count: 0, last_paid_on: null,
    ...over,
  }
}

function payment(over: Partial<SharePayment> = {}): SharePayment {
  return {
    id: 1, member_id: 1, amount: 200, currency: 'CNY', paid_on: '2026-12-01', prev_due_date: '2026-12-10', new_due_date: '2027-01-10',
    note: null, created_at: '2026-12-01T00:00:00', ...over,
  }
}

describe('memberStatus', () => {
  it('分出逾期 / 7 天内 / 正常 / 已下车 / 未设日期', () => {
    expect(memberStatus(member({ next_due_date: '2026-12-19' }), TODAY)).toBe('late')
    expect(memberStatus(member({ next_due_date: '2026-12-20' }), TODAY)).toBe('soon')
    expect(memberStatus(member({ next_due_date: '2026-12-27' }), TODAY)).toBe('soon')
    expect(memberStatus(member({ next_due_date: '2026-12-28' }), TODAY)).toBe('ok')
    expect(memberStatus(member({ is_active: false, next_due_date: '2026-12-01' }), TODAY)).toBe('off')
    expect(memberStatus(member({ next_due_date: null }), TODAY)).toBe('none')
  })
  it('isPending 只算在车的逾期和 7 天内', () => {
    expect(isPending(member({ next_due_date: '2026-12-01' }), TODAY)).toBe(true)
    expect(isPending(member({ next_due_date: '2026-12-01', is_active: false }), TODAY)).toBe(false)
    expect(isPending(member({ next_due_date: '2027-02-01' }), TODAY)).toBe(false)
  })
})

describe('金额折算', () => {
  it('车友按周期折成每月，没有汇率的外币按 0', () => {
    expect(memberMonthly(member({ amount: 580, amount_in_base: 580, cycle_count: 3 }), 'CNY')).toBeCloseTo(193.333, 2)
    expect(memberMonthly(member({ amount: 1200, amount_in_base: 1200, cycle: 'year' }), 'CNY')).toBe(100)
    expect(memberMonthly(member({ amount: 10, currency: 'USD', amount_in_base: null }), 'CNY')).toBe(0)
    expect(memberMonthly(member({ amount: 10, currency: 'CNY', amount_in_base: null }), 'CNY')).toBe(10)
  })
  it('母号停用或买断不计成本', () => {
    expect(subMonthlyCost(sub({ amount_in_base: 1080, amount: 150, currency: 'USD' }), 'CNY')).toBe(1080)
    expect(subMonthlyCost(sub({ is_active: false }), 'CNY')).toBe(0)
    expect(subMonthlyCost(sub({ billing_type: 'one_time' }), 'CNY')).toBe(0)
  })
})

describe('催款话术', () => {
  it('按快到期、今天、逾期换说法；只收款的项目不叫车费', () => {
    const car = sub({ name: '合租车1' })
    expect(dunText(member({ amount: 340, next_due_date: '2026-12-23' }), car, TODAY)).toBe('你好，合租车1 的车费 ¥340 12月23日到期（还有 3 天），方便时转我一下，谢谢。')
    expect(dunText(member({ amount: 340, next_due_date: TODAY }), car, TODAY)).toBe('你好，合租车1 的车费 ¥340 今天到期，方便时转我一下，谢谢。')
    expect(dunText(member({ amount: 99.5, currency: 'USD', next_due_date: '2026-12-12' }), car, TODAY)).toBe('你好，合租车1 的车费 $99.50 12月12日就到期了，已经过了 8 天，麻烦尽快转我一下，谢谢。')
    expect(dunText(member({ amount: 120, next_due_date: null }), sub({ name: '代付网费', billing_type: 'collect' }), TODAY)).toBe('你好，代付网费 ¥120 该交了，方便时转我一下，谢谢。')
  })
})

describe('buildFleets / carpoolStats', () => {
  const subs = [
    sub({ id: 1, name: 'A', next_renewal_date: '2027-01-05', amount: 600, amount_in_base: 600 }),
    sub({ id: 2, name: 'B', next_renewal_date: '2026-12-25', amount: 300, amount_in_base: 300 }),
    sub({ id: 3, name: '没车友', next_renewal_date: '2026-12-21' }),
    sub({ id: 4, name: 'C', next_renewal_date: null, billing_type: 'one_time' }),
  ]
  const members = [
    member({ id: 1, subscription_id: 1, name: '甲', amount: 200, amount_in_base: 200, next_due_date: '2026-12-15' }),
    member({ id: 2, subscription_id: 1, name: '乙', amount: 450, amount_in_base: 450, cycle_count: 3, next_due_date: '2027-01-30' }),
    member({ id: 3, subscription_id: 1, name: '丙', is_active: false, amount: 999, amount_in_base: 999, sort: -1 }),
    member({ id: 4, subscription_id: 2, name: '丁', amount: 400, amount_in_base: 400, next_due_date: '2026-12-22' }),
    member({ id: 5, subscription_id: 4, name: '戊', amount: 10, amount_in_base: 10, next_due_date: '2027-03-01' }),
  ]

  it('只有有车友的订阅才是母号，按母号下次续费日排序、没日期的最后', () => {
    const fleets = buildFleets(subs, members, 'CNY')
    expect(fleets.map((f) => f.sub.name)).toEqual(['B', 'A', 'C'])
  })

  it('车友在车的排前面；收支只算在车车友', () => {
    const a = buildFleets(subs, members, 'CNY').find((f) => f.sub.id === 1)!
    expect(a.members.map((m) => m.name)).toEqual(['甲', '乙', '丙'])
    expect(a.income).toBe(350) // 200 + 450/3
    expect(a.cost).toBe(600)
    expect(a.net).toBe(-250)
  })

  it('汇总母号数、车友数、每月应收和逾期', () => {
    const s = carpoolStats(buildFleets(subs, members, 'CNY'), 'CNY', TODAY)
    expect(s).toMatchObject({
      fleets: 3, activeMembers: 4, offMembers: 1,
      monthlyIncome: 760, monthlyCost: 900,
      overdueCount: 1, overdueAmount: 200,
      soonCount: 1, soonAmount: 400,
    })
  })

  it('待处理按缴费日排序，不含已下车和远期', () => {
    const list = pendingMembers(members, subs, TODAY)
    expect(list.map((x) => x.member.name)).toEqual(['甲', '丁'])
    expect(list[1].sub.name).toBe('B')
  })

  it('空位：排在在车车友后面，不算在车、不算应收，单独算坐满后能多收多少', () => {
    const withSeats = [
      ...members,
      member({ id: 6, subscription_id: 2, name: '空位', vacant: true, amount: 100, amount_in_base: 100, next_due_date: null }),
      member({ id: 7, subscription_id: 2, name: '空位', vacant: true, amount: 100, amount_in_base: 100, next_due_date: null, sort: -5 }),
    ]
    const b = buildFleets(subs, withSeats, 'CNY').find((f) => f.sub.id === 2)!
    expect(b.members.map((m) => m.id)).toEqual([4, 7, 6])
    expect([b.active.length, b.vacant.length, b.income, b.potential]).toEqual([1, 2, 400, 200])
    const s = carpoolStats(buildFleets(subs, withSeats, 'CNY'), 'CNY', TODAY)
    expect(s).toMatchObject({ activeMembers: 4, vacantSeats: 2, vacantIncome: 200, monthlyIncome: 760 })
    expect(memberStatus({ is_active: true, vacant: true, next_due_date: null }, TODAY)).toBe('vacant')
    expect(pendingMembers(withSeats, subs, TODAY).map((x) => x.member.id)).toEqual([1, 4])
  })

  it('同一个组合里没有车友的订阅，成本算进这辆车；组合里有两辆车时不分摊', () => {
    const list = [
      ...subs.map((s) => (s.id === 4 ? { ...s, bundle_id: 9 } : s)),
      sub({ id: 6, name: '机器年付', bundle_id: 9, amount: 600, amount_in_base: 600, cycle: 'year' }),
      sub({ id: 7, name: '机器月付', bundle_id: 9, amount: 3, currency: 'USD', amount_in_base: 21 }),
      sub({ id: 8, name: '停用的机器', bundle_id: 9, is_active: false }),
    ]
    const own = buildFleets(subs, members, 'CNY').find((f) => f.sub.id === 4)!
    const c = buildFleets(list, members, 'CNY').find((f) => f.sub.id === 4)!
    expect([own.shared.length, own.cost]).toEqual([0, 0])
    expect(c.shared.map((s) => s.name)).toEqual(['机器年付', '机器月付'])
    expect([c.cost, c.net]).toEqual([71, own.income - 71])
    const two = list.map((s) => (s.id === 1 ? { ...s, bundle_id: 9 } : s))
    expect(buildFleets(two, members, 'CNY').filter((f) => f.sub.bundle_id === 9).map((f) => [f.shared.length, f.cost])).toEqual([[0, 600], [0, 0]])
  })

  it('新建车队只能选还没有车友的订阅，启用的周期订阅在前', () => {
    const extra = [...subs, sub({ id: 5, name: '停用的', is_active: false, next_renewal_date: '2026-12-01' })]
    expect(fleetCandidates(extra, members).map((s) => s.name)).toEqual(['没车友', '停用的'])
  })
})

describe('payPreview', () => {
  it('按原缴费日顺延一个周期，月末不漂移', () => {
    expect(payPreview(member({ next_due_date: '2026-12-17', billing_anchor_day: 17 }), 'due', TODAY)).toBe('2027-01-17')
    expect(payPreview(member({ next_due_date: '2027-02-28', billing_anchor_day: 31 }), 'due', TODAY)).toBe('2027-03-31')
    expect(payPreview(member({ next_due_date: '2026-11-29', cycle_count: 3, billing_anchor_day: 29 }), 'due', TODAY)).toBe('2027-02-28')
  })
  it('从今天起算；没有缴费日时也按今天', () => {
    expect(payPreview(member({ next_due_date: '2026-10-01' }), 'today', TODAY)).toBe('2027-01-20')
    expect(payPreview(member({ next_due_date: null }), 'due', TODAY)).toBe('2027-01-20')
    expect(payPreview(member({ cycle: 'week', next_due_date: '2026-12-18' }), 'due', TODAY)).toBe('2026-12-25')
  })
})

describe('删除收款记录', () => {
  const m = member({ next_due_date: '2027-01-10' })
  const older = payment({ id: 1, prev_due_date: '2026-11-10', new_due_date: '2026-12-10' })
  const latest = payment({ id: 2, paid_on: '2026-11-25', prev_due_date: '2026-12-10', new_due_date: '2027-01-10' })
  it('只有最近记的一笔、且缴费日没被改过才会退回', () => {
    expect(deleteRestoresDue(latest, [latest, older], m)).toBe(true)
    expect(deleteRestoresDue(older, [latest, older], m)).toBe(false)
    expect(deleteRestoresDue(latest, [latest, older], member({ next_due_date: '2027-02-01' }))).toBe(false)
    expect(deleteRestoresDue(payment({ id: 3, prev_due_date: null }), [payment({ id: 3, prev_due_date: null })], m)).toBe(false)
  })
  it('最近记的一笔按 id 判断，不看收款日期', () => {
    expect(latestPayment([latest, older])?.id).toBe(2)
    expect(latestPayment([])).toBeNull()
  })
})

describe('日期文字', () => {
  it('订阅时长', () => {
    expect(sinceText('2026-12-20', TODAY)).toBe('今天开通')
    expect(sinceText('2026-12-08', TODAY)).toBe('已 12 天')
    expect(sinceText('2026-11-21', TODAY)).toBe('已 29 天')
    expect(sinceText('2026-11-20', TODAY)).toBe('已 1 个月')
    expect(sinceText('2026-03-12', TODAY)).toBe('已 9 个月')
    expect(sinceText('2025-12-20', TODAY)).toBe('已 1 年')
    expect(sinceText('2024-09-01', TODAY)).toBe('已 2 年 3 个月')
    expect(sinceText('2026-01-31', '2026-02-28')).toBe('已 1 个月')
    expect(sinceText('2027-01-01', TODAY)).toBeNull()
    expect(sinceText(null, TODAY)).toBeNull()
  })
  it('完整日期和月日', () => {
    expect(fullDate('2025-03-12')).toBe('2025年3月12日')
    expect(monthDay('2027-01-17')).toBe('1月17日')
    expect(fullDate(null)).toBe('—')
  })
})

describe('车友表单', () => {
  it('提醒天数去重排序', () => {
    expect(parseRemind('1, 3,0,3,abc,400')).toEqual([3, 1, 0])
    expect(formatRemind([0, 3, 1, 3])).toBe('3,1,0')
    expect(formatRemind([])).toBe('')
  })
  it('新车友默认跟母号的货币、周期和下次续费日', () => {
    const f = blankMemberForm(sub({ currency: 'USD', cycle: 'month', cycle_count: 1, next_renewal_date: '2026-12-28' }))
    expect(f).toMatchObject({ currency: 'USD', cycle: 'month', cycle_count: '1', next_due_date: '2026-12-28', remind: [3, 1, 0], is_active: true })
    expect(blankMemberForm(sub({ billing_type: 'one_time', cycle: 'year' })).cycle).toBe('month')
  })
  it('校验必填和数字', () => {
    const f = { ...blankMemberForm(sub()), name: ' ', amount: '', cycle_count: '0' }
    expect(Object.keys(validateMemberForm(f)).sort()).toEqual(['amount', 'cycle_count', 'name'])
    expect(validateMemberForm({ ...f, name: '老张', amount: '0', cycle_count: '3' })).toEqual({})
    expect(validateMemberForm({ ...f, name: '老张', amount: '-1', cycle_count: '1' }).amount).toBeTruthy()
  })
  it('提交时去掉空白、空值传 null', () => {
    const p = memberPayload({ ...blankMemberForm(sub()), name: ' 老张 ', amount: '199.999', contact: '  ', next_due_date: '', notes: '  席位 2 ' })
    expect(p).toMatchObject({ name: '老张', amount: 200, contact: null, next_due_date: null, joined_on: null, notes: '席位 2', remind_days_before: '3,1,0' })
  })
})
