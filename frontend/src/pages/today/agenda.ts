// 「今天」页的时刻表：把付母号 / 续费、收车费、保号、试用和取消截止，按日期排成一条线。
import type { ShareMember, Subscription } from '@/api/types'
import { diffDays, todayYMD } from '@/lib/billing'
import { memberBase, round2 } from '@/pages/carpool/model'

export type EventKind = 'pay' | 'collect' | 'keep' | 'deadline'

export interface AgendaEvent {
  key: string
  kind: EventKind
  date: string
  /** 距今天几天，负数是已过期 */
  days: number
  sub: Subscription
  /** collect：同一辆车同一天要收的车友 */
  members: ShareMember[]
  /** 折成基准货币的金额；付出去为正数 */
  amountBase: number
  /** deadline：试用结束 / 取消截止 */
  note?: string
}

export interface AgendaDay { date: string; days: number; events: AgendaEvent[] }

const ORDER: Record<EventKind, number> = { deadline: 0, pay: 1, collect: 2, keep: 3 }

export function buildAgenda(subs: Subscription[], members: ShareMember[], base: string, today = todayYMD()): AgendaEvent[] {
  const out: AgendaEvent[] = []
  const byId = new Map(subs.map((s) => [s.id, s]))
  const push = (e: Omit<AgendaEvent, 'days'>) => {
    try { out.push({ ...e, days: diffDays(today, e.date) }) } catch { /* 日期坏了就不排 */ }
  }
  for (const s of subs) {
    if (!s.is_active) continue
    if (s.billing_type === 'recurring' && s.next_renewal_date) {
      const amount = s.amount_in_base ?? (s.currency === base ? s.amount : 0)
      push({ key: `s${s.id}`, kind: s.keep_action ? 'keep' : 'pay', date: s.next_renewal_date, sub: s, members: [], amountBase: amount })
    }
    for (const [date, note] of [[s.trial_end, '试用结束'], [s.cancel_by, '最晚这天取消']] as const) {
      if (date && date >= today) push({ key: `d${s.id}${note}`, kind: 'deadline', date, sub: s, members: [], amountBase: 0, note })
    }
  }
  const groups = new Map<string, ShareMember[]>()
  for (const m of members) {
    const s = byId.get(m.subscription_id)
    if (!s?.is_active || !m.is_active || m.vacant || !m.next_due_date) continue
    const k = `m${m.subscription_id}|${m.next_due_date}`
    groups.set(k, [...(groups.get(k) || []), m])
  }
  for (const [key, list] of groups) {
    push({
      key, kind: 'collect', date: list[0].next_due_date!, sub: byId.get(list[0].subscription_id)!,
      members: list.sort((a, b) => a.sort - b.sort || a.id - b.id),
      amountBase: round2(list.reduce((n, m) => n + memberBase(m, base), 0)),
    })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || ORDER[a.kind] - ORDER[b.kind] || a.sub.name.localeCompare(b.sub.name, 'zh-CN'))
}

/** 过期的 + 未来 horizon 天内的，按天分组；都没有时给出最近的一天，免得页面空着 */
export function agendaDays(events: AgendaEvent[], horizon = 30): { late: AgendaEvent[]; days: AgendaDay[]; beyond: boolean } {
  const late = events.filter((e) => e.days < 0)
  let next = events.filter((e) => e.days >= 0 && e.days <= horizon)
  const beyond = !next.length
  if (beyond) {
    const first = events.find((e) => e.days > horizon)
    next = first ? events.filter((e) => e.date === first.date) : []
  }
  const days: AgendaDay[] = []
  for (const e of next) {
    const last = days[days.length - 1]
    if (last?.date === e.date) last.events.push(e)
    else days.push({ date: e.date, days: e.days, events: [e] })
  }
  return { late, days, beyond }
}
