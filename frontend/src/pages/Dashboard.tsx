// 今天：接下来要付谁、收谁、保哪张卡，一条时刻表排到底；右边是每月收支和车位。
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Check, Plus } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { api } from '@/api/client'
import { useDashboard, useMembers, useSubscriptions } from '@/api/hooks'
import type { Insights, ShareMember, Subscription } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { RenewDialog } from '@/components/RenewDialog'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { PageHeader, Skeleton } from '@/components/ui/misc'
import { parseYMD } from '@/lib/billing'
import { useToday } from '@/lib/useToday'
import { cn } from '@/lib/cn'
import { daysText, displayName, money, shortDate, weekdayName } from '@/lib/format'
import { messageTargets } from '@/lib/contact'
import { buildFleets } from '@/pages/carpool/model'
import { RateNote } from '@/components/RateNote'
import { MessageLinks } from '@/pages/carpool/MemberLinks'
import { PayDialog, type PayTarget } from '@/pages/carpool/PayDialog'
import { Seats } from '@/pages/carpool/Seats'
import { KeepDialog } from '@/pages/sims/KeepDialog'
import { keepActionLabel } from '@/pages/sims/model'
import { agendaDays, buildAgenda, type AgendaEvent, type EventKind } from './today/agenda'

interface Handlers { onRenew: (s: Subscription) => void; onKeep: (s: Subscription) => void; onPay: (m: ShareMember, s: Subscription) => void }

export default function TodayPage() {
  const { user } = useAuth()
  const dash = useDashboard()
  const subsQ = useSubscriptions()
  const membersQ = useMembers()
  const [renewing, setRenewing] = useState<Subscription | null>(null)
  const [keeping, setKeeping] = useState<Subscription | null>(null)
  const [paying, setPaying] = useState<PayTarget | null>(null)
  const base = dash.data?.base_currency || user?.base_currency || 'CNY'
  const today = useToday()

  const subs = useMemo(() => subsQ.data || [], [subsQ.data])
  const members = useMemo(() => membersQ.data || [], [membersQ.data])
  const events = useMemo(() => buildAgenda(subs, members, base, today), [subs, members, base, today])
  const { late, days, beyond } = useMemo(() => agendaDays(events), [events])
  const fleets = useMemo(() => buildFleets(subs, members, base), [subs, members, base])
  const loading = subsQ.isLoading || membersQ.isLoading || dash.isLoading
  const h: Handlers = { onRenew: setRenewing, onKeep: setKeeping, onPay: (member, sub) => setPaying({ member, sub }) }

  const dueNow = events.filter((e) => e.days === 0).length
  const next = events.find((e) => e.days > 0)
  const { month, day } = parseYMD(today)
  const headline = late.length ? `${late.length} 件事过期了` : dueNow ? `今天有 ${dueNow} 件事` : '今天没有要处理的'

  return (
    <div>
      <PageHeader
        title={loading ? '正在加载' : subs.length ? headline : `你好，${user?.username}`}
        desc={loading ? ' ' : (
          <>
            {month}月{day}日 {weekdayName(today)}
            {next && <>，下一件在{daysText(next.date) === '明天' ? '明天' : `${shortDate(next.date)}（${daysText(next.date)}）`}：{eventTitle(next)}</>}
            {!subs.length && '，先把第一个订阅、服务器或手机卡记下来'}
          </>
        )}
      />

      {loading ? (
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>
          <Skeleton className="h-64" />
        </div>
      ) : !subs.length ? <Welcome /> : (
        <div className="grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section aria-label="时刻表" className="min-w-0">
            {late.length > 0 && <Station tone="late" big={late.length} small="件过期" events={late} h={h} base={base} showDate />}
            <Station tone="now" big={day} small={`${month}月 ${weekdayName(today)}`} events={days[0]?.days === 0 ? days[0].events : []} h={h} base={base} empty="今天没有要付、要收或要保号的" />
            {days.filter((d) => d.days > 0).map((d) => {
              const p = parseYMD(d.date)
              return <Station key={d.date} tone={d.days <= 7 ? 'soon' : 'plain'} big={p.day} small={`${p.month}月 ${weekdayName(d.date)}`} when={daysText(d.date)} events={d.events} h={h} base={base} />
            })}
            <div className="grid grid-cols-[44px_20px_minmax(0,1fr)] gap-x-2.5 sm:grid-cols-[76px_26px_minmax(0,1fr)] sm:gap-x-4">
              <span /><span className="relative"><span className="absolute top-0 left-1/2 h-4 w-[3px] -translate-x-1/2 bg-line-strong" /><span className="absolute top-4 left-1/2 h-[3px] w-4 -translate-x-1/2 bg-line-strong" /></span>
              <p className="pt-1.5 text-[14px] text-muted">
                {beyond ? (days.length ? '30 天内没有安排，上面是最近的一件。' : '还没有带日期的安排。') : '往后 30 天就这些。'}{' '}
                <Link to="/calendar" className="text-accent-strong underline-offset-2 hover:underline">看完整日历</Link>
              </p>
            </div>
          </section>

          <aside className="flex min-w-0 flex-col gap-10">
            <MonthBalance cost={dash.data?.month_spend ?? 0} income={dash.data?.month_income ?? 0} net={dash.data?.month_net ?? 0} budget={dash.data?.monthly_budget ?? null} base={base} />
            {fleets.length > 0 && (
              <section>
                <SideHead title="车位" to="/carpool" />
                <ul className="divide-y divide-line border-y border-line">
                  {fleets.map((f) => (
                    <li key={f.sub.id}>
                      <Link to={`/carpool?sub=${f.sub.id}`} className="block py-3.5 hover:bg-surface-2">
                        <span className="mb-2 flex items-center gap-2 text-[15px] text-fg">
                          <SubIcon icon={f.sub.icon} name={f.sub.name} size={20} /><span className="truncate font-medium">{f.sub.name}</span>
                          <span className="ml-auto shrink-0 text-[14px] text-muted">{f.vacant.length ? `空 ${f.vacant.length} 个` : '坐满了'}</span>
                        </span>
                        <Seats members={f.members} mini />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <Categories />
          </aside>
        </div>
      )}

      <RenewDialog key={`r${renewing?.id}`} sub={renewing} onClose={() => setRenewing(null)} />
      <KeepDialog key={`k${keeping?.id}`} sim={keeping} onClose={() => setKeeping(null)} />
      <PayDialog key={paying?.member.id ?? 'none'} target={paying} onClose={() => setPaying(null)} />
    </div>
  )
}

function eventTitle(e: AgendaEvent) {
  if (e.kind === 'collect') return e.members.length > 1 ? `收 ${e.sub.name} ${e.members.length} 人车费` : `收 ${e.members[0].name} 车费`
  if (e.kind === 'keep') return `给 ${e.sub.name} 保号`
  if (e.kind === 'deadline') return `${e.sub.name} ${e.note}`
  return `付 ${e.sub.name}`
}

const LINE_CHAR: Record<EventKind, string> = { pay: '付', collect: '收', keep: '保', deadline: '截' }
const LINE_TONE: Record<EventKind, string> = { pay: 'bg-fg text-bg', collect: 'bg-ok text-bg', keep: 'bg-accent text-on-accent', deadline: 'border-2 border-fg text-fg' }

/** 时刻表里的一站：左边大日期，中间线路，右边这一天的事 */
function Station({ tone, big, small, when, events, h, base, empty, showDate }: {
  tone: 'late' | 'now' | 'soon' | 'plain'; big: number; small: string; when?: string; events: AgendaEvent[]; h: Handlers; base: string; empty?: string; showDate?: boolean
}) {
  return (
    <div className="grid grid-cols-[44px_20px_minmax(0,1fr)] gap-x-2.5 sm:grid-cols-[76px_26px_minmax(0,1fr)] sm:gap-x-4">
      <div className="pb-8 text-right">
        <div className={cn('num text-[34px] leading-[0.95] font-semibold sm:text-[46px]', tone === 'late' ? 'text-late' : 'text-fg')}>{big}</div>
        <div className={cn('mt-1 text-[13px] leading-tight sm:text-[14px]', tone === 'late' ? 'text-late' : 'text-muted')}>{small.split(' ').map((w) => <span key={w} className="ml-1 inline-block whitespace-nowrap">{w}</span>)}</div>
      </div>
      <div className="relative" aria-hidden>
        <span className={cn('absolute top-0 bottom-0 left-1/2 w-[3px] -translate-x-1/2', tone === 'late' ? 'bg-late' : 'bg-line-strong')} />
        <span className={cn('absolute top-2.5 left-1/2 size-[18px] -translate-x-1/2 rounded-full border-[4px] sm:top-3.5',
          tone === 'late' ? 'border-late bg-bg' : tone === 'now' ? 'size-[22px] border-fg bg-now' : 'border-fg bg-bg')} />
      </div>
      <div className="min-w-0 pb-8">
        {tone === 'now' && <span className="mb-1 inline-block rounded-[4px] bg-now px-2 py-0.5 text-[14px] font-bold text-on-now">今天</span>}
        {when && <div className={cn('mb-0.5 pt-1.5 text-[14px]', tone === 'soon' ? 'font-semibold text-soon' : 'text-muted')}>{when}</div>}
        {events.length ? <ul className="divide-y divide-line">{events.map((e) => <EventRow key={e.key} e={e} h={h} base={base} showDate={showDate} />)}</ul>
          : <p className="py-1.5 text-[15px] text-muted">{empty}</p>}
      </div>
    </div>
  )
}

function EventRow({ e, h, base, showDate }: { e: AgendaEvent; h: Handlers; base: string; showDate?: boolean }) {
  const s = e.sub
  const sum = e.kind === 'collect' && new Set(e.members.map((m) => m.currency)).size === 1
    ? money(e.members.reduce((n, m) => n + m.amount, 0), e.members[0].currency)
    : e.kind === 'collect' ? money(e.amountBase, base) : s.amount > 0 ? money(s.amount, s.currency) : ''
  const foreign = e.kind !== 'collect' && s.amount > 0 && s.currency !== base && s.amount_in_base != null
  const sub: ReactNode[] = []
  if (showDate) sub.push(<span key="l" className="font-medium text-late">{shortDate(e.date)}，{daysText(e.date)}</span>)
  if (e.kind === 'pay') sub.push(<span key="m">{s.auto_renew ? '自动扣款，到期自动顺延' : '要手动续费'}</span>)
  if (e.kind === 'keep') sub.push(<span key="k">{s.auto_renew ? '自动扣费，到期自动顺延' : keepActionLabel(s.keep_action)}{s.keep_detail ? `：${s.keep_detail}` : ''}</span>)
  if (e.kind !== 'collect' && s.plan) sub.push(<span key="p">{s.plan}</span>)
  if (e.kind === 'collect' && e.members.length === 1 && messageTargets(e.members[0].contact).length) sub.push(<MessageLinks key="c" m={e.members[0]} />)

  const action = e.kind === 'pay' ? <Button size="sm" onClick={() => h.onRenew(s)}>标记已付</Button>
    : e.kind === 'keep' ? s.auto_renew ? null : <Button size="sm" onClick={() => h.onKeep(s)}>标记已保号</Button>
      : e.kind === 'collect' && e.members.length === 1 ? <Button size="sm" onClick={() => h.onPay(e.members[0], s)}>标记已收</Button> : null

  const href = e.kind === 'collect' ? `/carpool?sub=${s.id}` : e.kind === 'keep' ? `/sims?sim=${s.id}` : `/subscriptions?edit=${s.id}`
  return (
    <li className="py-3">
      <div className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 sm:grid-cols-[28px_minmax(0,1fr)_auto_auto]">
        <span className={cn('grid size-7 place-items-center rounded-full text-[14px] font-bold', LINE_TONE[e.kind])}>{LINE_CHAR[e.kind]}</span>
        <div className="flex min-w-0 items-center gap-2">
          <SubIcon icon={s.icon} name={s.name} size={20} className="hidden sm:inline-flex" />
          <Link to={href} className="min-w-0 text-[17px] leading-snug font-semibold break-words text-fg underline-offset-2 hover:underline sm:truncate">
            {s.name}{e.kind === 'collect' && <span className="font-normal text-soft"> {e.members.length > 1 ? `${e.members.length} 人${s.billing_type === 'collect' ? '' : '车费'}` : e.members[0].name}</span>}
            {e.kind === 'deadline' && <span className="font-normal text-soft"> {e.note}</span>}
          </Link>
        </div>
        <div className="text-right">
          {sum && <div className={cn('num text-[20px] leading-tight font-semibold', e.kind === 'collect' ? 'text-ok' : 'text-fg')}>{e.kind === 'collect' && '+'}{sum}</div>}
          {foreign && <div className="num text-[13px] text-muted">≈ {money(s.amount_in_base, base)}</div>}
        </div>
        {action && <div className="hidden sm:row-span-2 sm:block">{action}</div>}
        {(sub.length > 0 || action) && (
          <div className="col-start-2 col-end-4 mt-0.5 flex items-start justify-between gap-3 text-[14px] text-muted sm:col-end-3">
            <div className="flex min-w-0 flex-wrap gap-x-3 pt-0.5">{sub}</div>
            {action && <div className="mt-1 shrink-0 sm:hidden">{action}</div>}
          </div>
        )}
      </div>
      {e.members.length > 1 && (
        <>
        <p className="mt-1.5 text-[14px] text-muted sm:pl-10">交了就点名字标记</p>
        <ul className="mt-2 flex flex-wrap gap-2 sm:pl-10">
          {e.members.map((m) => (
            <li key={m.id} className="flex max-w-full flex-wrap items-center gap-x-2 gap-y-1">
              <button onClick={() => h.onPay(m, s)} title={m.contact || undefined}
                className="group flex h-9 items-center gap-2 rounded-[var(--radius-ctl)] border border-line-strong bg-surface pr-2 pl-3 text-[14px] hover:border-fg">
                <span className="max-w-36 truncate text-fg">{m.name}</span><span className="num text-[15px] text-muted">{money(m.amount, m.currency)}</span>
                <span className="grid size-5 place-items-center rounded-full border border-line-strong text-transparent group-hover:border-ok group-hover:text-ok" aria-hidden><Check className="size-3.5" /></span>
                <span className="sr-only">，点击标记已收</span>
              </button>
              <MessageLinks m={m} className="text-[14px]" />
            </li>
          ))}
        </ul>
        </>
      )}
    </li>
  )
}

function SideHead({ title, to }: { title: string; to: string }) {
  return (
    <div className="mb-2.5 flex items-baseline justify-between">
      <h2 className="text-[19px] font-bold text-fg">{title}</h2>
      <Link to={to} className="flex items-center gap-1 text-[14px] text-muted hover:text-fg">全部<ArrowRight className="size-3.5" /></Link>
    </div>
  )
}

/** 每月收支：收和付两根条同一把尺子，差额就是结余 */
function MonthBalance({ cost, income, net, budget, base }: { cost: number; income: number; net: number; budget: number | null; base: string }) {
  const max = Math.max(cost, income, 1)
  const out = Math.max(0, -net)
  return (
    <section>
      <SideHead title="每月收支" to="/reports" />
      <div className="border-t-[3px] border-fg pt-3">
        <div className="text-[14px] text-muted">{income > 0 ? (net >= 0 ? '车费付掉所有订阅后，还剩' : '扣掉车费，自己要出') : '所有订阅每月约'}</div>
        <div className={cn('num text-[48px] leading-[1.1] font-semibold', income > 0 && net >= 0 ? 'text-ok' : 'text-fg')}>{money(income > 0 ? Math.abs(net) : cost, base)}</div>
        {income > 0 && (
          <dl className="mt-3 space-y-2.5 text-[14px]">
            {([['收车费', income, 'bg-ok'], ['付订阅', cost, 'bg-fg']] as const).map(([k, v, c]) => (
              <div key={k}>
                <div className="flex justify-between"><dt className="text-soft">{k}</dt><dd className="num text-[16px] text-fg">{money(v, base)}</dd></div>
                <div className="mt-1 h-2.5 bg-surface-3"><div className={cn('h-full', c)} style={{ width: `${(v / max) * 100}%` }} /></div>
              </div>
            ))}
          </dl>
        )}
        <RateNote className="mt-3 block text-[13px] text-muted" />
        {budget ? (
          <p className={cn('mt-3 text-[14px]', out > budget ? 'font-medium text-late' : 'text-muted')}>
            {out > budget ? `超出预算 ${money(out - budget, base)}` : `预算 ${money(budget, base)}，还有 ${money(budget - out, base)}`}
          </p>
        ) : null}
      </div>
    </section>
  )
}

/** 按分类的月支出；只有一类时没什么可比的，不显示 */
function Categories() {
  const q = useQuery({ queryKey: ['reports', 'insights'], queryFn: () => api.get<Insights>('/api/reports/insights') })
  const rows = (q.data?.breakdown || []).filter((r) => r.monthly > 0)
  if (rows.length < 2) return null
  const shown = rows.slice(0, 6)
  return (
    <section>
      <SideHead title="钱花在哪" to="/reports" />
      <ul className="space-y-2.5 border-t border-line pt-3 text-[14px]">
        {shown.map((r) => (
          <li key={r.category}>
            <div className="flex justify-between gap-3"><span className="truncate text-soft">{displayName(r.category)}</span><span className="num text-[16px] text-fg">{money(r.monthly, q.data!.base_currency)}</span></div>
            <div className="mt-1 h-1.5 bg-surface-3"><div className="h-full bg-accent" style={{ width: `${(r.monthly / shown[0].monthly) * 100}%` }} /></div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Welcome() {
  const items = [
    { to: '/subscriptions?new=1', t: '服务器和会员', d: '商家、国家、金额、哪天续费。自动扣款的到期会自己顺延，手动的会一直提醒到你续完。' },
    { to: '/carpool', t: '车队', d: '母号什么时候付，每位车友什么时候交，谁还没交，还空几个位。' },
    { to: '/sims?new=1', t: '手机卡保号', d: '几号之前要充值或发短信，每次延长多久，过期多久会被回收。' },
  ]
  return (
    <div className="grid gap-8 sm:grid-cols-3">
      {items.map((x) => (
        <Link key={x.t} to={x.to} className="group border-t-[3px] border-fg pt-3">
          <span className="flex items-center gap-2 text-[20px] font-bold text-fg"><Plus className="size-5" />{x.t}</span>
          <span className="mt-1.5 block text-[15px] text-muted group-hover:text-soft">{x.d}</span>
        </Link>
      ))}
    </div>
  )
}
