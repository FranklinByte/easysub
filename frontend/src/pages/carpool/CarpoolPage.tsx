// 车队：和车友合租的订阅（母号）。每个车友有自己的车费、周期和下次缴费日，到期提醒你去收；每笔收款都有记录。
import { AlertTriangle, CalendarCheck, CarFront, HandCoins, Plus, TriangleAlert, UsersRound, Wallet } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { useMembers, useSubscriptions } from '@/api/hooks'
import type { ShareMember, Subscription } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { RenewDialog } from '@/components/RenewDialog'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { Card, StatCard } from '@/components/ui/Card'
import { useConfirm } from '@/components/ui/Dialog'
import { EmptyState, PageHeader, Skeleton } from '@/components/ui/misc'
import { todayYMD } from '@/lib/billing'
import { cn } from '@/lib/cn'
import { cycleSuffix, money, shortDate, weekdayName } from '@/lib/format'
import { FleetCard, type MemberHandlers } from './FleetCard'
import { useInvalidateMembers } from './hooks'
import { MemberDialog, type MemberTarget } from './MemberDialog'
import { buildFleets, carpoolStats, fleetCandidates, memberStatus, pendingMembers, type PendingItem } from './model'
import { MemberAvatar, memberDueText } from './parts'
import { PayDialog, type PayTarget } from './PayDialog'
import { PaymentsDialog } from './PaymentsDialog'
import { PickSubDialog } from './PickSubDialog'

export default function CarpoolPage() {
  const { user } = useAuth()
  const base = user?.base_currency || 'CNY'
  const subsQ = useSubscriptions()
  const membersQ = useMembers()
  const invalidate = useInvalidateMembers()
  const confirm = useConfirm()
  const [params, setParams] = useSearchParams()
  const today = todayYMD()

  const [picking, setPicking] = useState(false)
  const [memberForm, setMemberForm] = useState<{ key: number; target: MemberTarget } | null>(null)
  const [paying, setPaying] = useState<PayTarget | null>(null)
  const [history, setHistory] = useState<{ member: ShareMember; sub: Subscription } | null>(null)
  const [renewing, setRenewing] = useState<Subscription | null>(null)
  const [highlight, setHighlight] = useState<number | null>(null)
  /** 等这个母号的卡片出现后滚过去（新建车队时卡片要等列表刷新才有） */
  const scrollTarget = useRef<number | null>(null)

  const subs = useMemo(() => subsQ.data || [], [subsQ.data])
  const members = useMemo(() => membersQ.data || [], [membersQ.data])
  const fleets = useMemo(() => buildFleets(subs, members, base), [subs, members, base])
  const stats = useMemo(() => carpoolStats(fleets, base, today), [fleets, base, today])
  const pending = useMemo(() => pendingMembers(members, subs, today), [members, subs, today])
  const candidates = useMemo(() => fleetCandidates(subs, members), [subs, members])

  function focusFleet(id: number) {
    scrollTarget.current = id
    setHighlight(id)
  }

  const openAdd = (sub: Subscription) => setMemberForm({ key: Date.now(), target: { mode: 'create', sub } })
  const openAddVacant = (sub: Subscription) => setMemberForm({ key: Date.now(), target: { mode: 'create', sub, vacant: true } })
  const openEdit = (member: ShareMember, sub: Subscription) => setMemberForm({ key: Date.now(), target: { mode: 'edit', sub, member } })

  // ---------- /carpool?sub=<id>：滚到这个母号并高亮；还没有车友的订阅直接打开「添加车友」 ----------
  useEffect(() => {
    const raw = params.get('sub')
    if (!raw || !subsQ.data || !membersQ.data) return
    const id = Number(raw)
    const next = new URLSearchParams(params)
    next.delete('sub')
    setParams(next, { replace: true })
    const sub = subsQ.data.find((s) => s.id === id)
    if (!sub) { toast.error('找不到这个订阅，可能已被删除'); return }
    if (!membersQ.data.some((m) => m.subscription_id === id)) {
      setMemberForm({ key: Date.now(), target: { mode: 'create', sub } })
      return
    }
    focusFleet(id)
  }, [params, setParams, subsQ.data, membersQ.data])

  useEffect(() => {
    const id = scrollTarget.current
    if (id === null) return
    const el = document.getElementById(`fleet-${id}`)
    if (!el) return
    scrollTarget.current = null
    requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }, [fleets, highlight])

  useEffect(() => {
    if (highlight === null) return
    const t = setTimeout(() => setHighlight(null), 2400)
    return () => clearTimeout(t)
  }, [highlight])

  // ---------- 车友操作 ----------
  const setActive = async (m: ShareMember, active: boolean, undo = true) => {
    try {
      await api.put(`/api/members/${m.id}`, { is_active: active })
      invalidate(true)
      toast.success(active ? `「${m.name}」重新上车了` : `「${m.name}」已下车，不再提醒，也不计入应收`, undo ? {
        action: { label: '撤销', onClick: () => { void setActive(m, !active, false) } },
      } : undefined)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '操作失败')
    }
  }

  const remove = async (m: ShareMember) => {
    const ok = await confirm(m.vacant && !m.payment_count ? {
      title: '删除这个空位？',
      desc: `车队里会少一个 ${money(m.amount, m.currency)}${cycleSuffix(m.cycle, m.cycle_count)} 的车位。`,
      confirmText: '删除',
      danger: true,
    } : {
      title: `删除车友「${m.name}」？`,
      desc: m.payment_count
        ? `这位车友的 ${m.payment_count} 笔收款记录也会一起删除，无法恢复。只是不再合租的话，用「下车」就好，记录会保留。`
        : '删除后无法恢复。只是不再合租的话，用「下车」就好。',
      confirmText: '删除',
      danger: true,
    })
    if (!ok) return
    try {
      await api.del(`/api/members/${m.id}`)
      toast.success(m.vacant ? '已删除空位' : `已删除车友「${m.name}」`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '删除失败')
    } finally {
      invalidate(true)
    }
  }

  const h: MemberHandlers = {
    onPay: (member, sub) => setPaying({ member, sub }),
    onHistory: (member, sub) => setHistory({ member, sub }),
    onEdit: openEdit,
    onToggle: (m) => setActive(m, !m.is_active),
    onDelete: remove,
    onFill: (member, sub) => setMemberForm({ key: Date.now(), target: { mode: 'edit', sub, member, fill: true } }),
  }

  const loading = subsQ.isLoading || membersQ.isLoading
  const failed = subsQ.isError || membersQ.isError
  const newFleet = <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setPicking(true)} disabled={loading}>新建车队</Button>

  return (
    <div>
      <PageHeader
        title="车队"
        desc={loading ? '正在加载…' : fleets.length ? (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>和车友合租的订阅，记下每个人的车费和缴费日，到期提醒你去收</span>
            {stats.overdueCount > 0 && <span className="inline-flex items-center gap-1.5 text-late"><span className="size-1.5 rounded-full bg-late" />{stats.overdueCount} 位逾期未交</span>}
          </span>
        ) : '和车友合租的订阅，记下每个人的车费和缴费日，到期提醒你去收'}
        actions={newFleet}
      />

      {loading ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[118px] rounded-2xl" />)}</div>
          <Skeleton className="h-28 rounded-2xl" />
          {[0, 1].map((i) => <Skeleton key={i} className="h-72 rounded-2xl" />)}
        </div>
      ) : failed ? (
        <Card>
          <EmptyState icon={<TriangleAlert />} title="车队加载失败" desc={((subsQ.error || membersQ.error) as Error | null)?.message}
            action={<Button onClick={() => { void subsQ.refetch(); void membersQ.refetch() }}>重试</Button>} />
        </Card>
      ) : fleets.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CarFront />}
            title="还没有车队"
            desc="和车友合租的订阅：记录每个车友的车费和缴费日，到期提醒你去收。比如 ChatGPT Team、Google AI Ultra 家庭组的母号。"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setPicking(true)}>新建车队</Button>
                <Link to="/subscriptions?new=1"><Button>先新建订阅</Button></Link>
              </div>
            }
          />
        </Card>
      ) : (
        <>
          {/* 统计 */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatCard label="母号" value={stats.fleets} icon={<CarFront />} hint={stats.monthlyCost > 0 ? `每月成本约 ${money(Math.round(stats.monthlyCost), base)}` : undefined} />
            <StatCard label="在车车友" value={stats.activeMembers} icon={<UsersRound />} tone="info"
              hint={[stats.vacantSeats ? `${stats.vacantSeats} 个空位` : '', stats.offMembers ? `${stats.offMembers} 位已下车` : ''].filter(Boolean).join('，') || '全部在车'} />
            <StatCard
              label="本月应收"
              value={money(stats.monthlyIncome, base)}
              icon={<Wallet />}
              tone="ok"
              hint={stats.monthlyCost > 0 ? (stats.monthlyIncome >= stats.monthlyCost
                ? `覆盖母号成本，每月结余约 ${money(Math.round(stats.monthlyIncome - stats.monthlyCost), base)}`
                : `母号成本还差约 ${money(Math.round(stats.monthlyCost - stats.monthlyIncome), base)}/月`) : '按每月折算'}
            />
            {stats.overdueCount > 0 ? (
              <StatCard label="逾期待收" value={stats.overdueCount} icon={<AlertTriangle />} tone="late" hint={`合计约 ${money(stats.overdueAmount, base)}`} />
            ) : (
              <StatCard label="逾期待收" value={0} icon={<CalendarCheck />} tone="ok" hint="车友都按时交了" />
            )}
          </div>

          <PendingStrip items={pending} today={today} onPay={(it) => setPaying({ member: it.member, sub: it.sub })} />

          <div className="mt-6 space-y-5">
            {fleets.map((f) => (
              <FleetCard key={f.sub.id} fleet={f} base={base} highlight={highlight === f.sub.id} h={h} onRenew={setRenewing} onAdd={openAdd} onAddVacant={openAddVacant} />
            ))}
          </div>
        </>
      )}

      {picking && (
        <PickSubDialog
          candidates={candidates}
          onClose={() => setPicking(false)}
          onPick={(s) => { setPicking(false); openAdd(s) }}
        />
      )}
      {memberForm && (
        <MemberDialog
          key={memberForm.key}
          target={memberForm.target}
          onClose={() => setMemberForm(null)}
          onSaved={(m) => {
            // 新组的车队：滚到新卡片并高亮
            if (memberForm.target.mode === 'create' && !fleets.some((f) => f.sub.id === m.subscription_id)) focusFleet(m.subscription_id)
          }}
        />
      )}
      <PayDialog key={paying?.member.id ?? 'none'} target={paying} onClose={() => setPaying(null)} />
      {history && (
        <PaymentsDialog
          member={history.member}
          sub={history.sub}
          base={base}
          onClose={() => setHistory(null)}
          onPay={(m) => { const sub = history.sub; setHistory(null); setPaying({ member: m, sub }) }}
        />
      )}
      <RenewDialog key={renewing?.id} sub={renewing} onClose={() => setRenewing(null)} />
    </div>
  )
}

/** 待处理：所有母号里逾期和 7 天内到期的车友，按缴费日排 */
function PendingStrip({ items, today, onPay }: { items: PendingItem[]; today: string; onPay: (it: PendingItem) => void }) {
  if (!items.length) {
    return (
      <div className="mt-6 flex items-center gap-2.5 rounded-[var(--radius-card)] border border-line bg-surface px-4 py-3 text-[13px] text-muted">
        <CalendarCheck className="size-4 shrink-0 text-ok" />近 7 天没有要收的车费，一切正常
      </div>
    )
  }
  const lateCount = items.filter((it) => memberStatus(it.member, today) === 'late').length
  return (
    <section className="mt-6" aria-label="待处理">
      <div className="mb-2.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 px-1">
        <h2 className="text-[15px] font-semibold text-fg">待处理</h2>
        <span className="text-[12.5px] text-muted">
          {lateCount > 0 && <span className="text-late">{lateCount} 位已逾期</span>}
          {lateCount > 0 && items.length > lateCount && '，'}
          {items.length > lateCount && <span className="text-soon">{items.length - lateCount} 位 7 天内到期</span>}
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((it) => {
          const st = memberStatus(it.member, today)
          const m = it.member
          return (
            <Card key={m.id} className={cn('flex items-center gap-3 p-3.5', st === 'late' ? 'border-late/40 bg-[linear-gradient(180deg,var(--color-late-soft),transparent_70%)]' : 'border-soon/30')}>
              <div className="relative shrink-0">
                <MemberAvatar name={m.name} size={40} />
                <SubIcon icon={it.sub.icon} name={it.sub.name} size={20} className="absolute -right-1.5 -bottom-1 border-2 border-surface" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-baseline gap-1.5">
                  <span className="truncate text-sm font-medium text-fg">{m.name}</span>
                  <span className="num shrink-0 text-[13px] font-semibold text-fg">
                    {money(m.amount, m.currency)}<span className="text-[11px] font-normal text-faint">{cycleSuffix(m.cycle, m.cycle_count)}</span>
                  </span>
                </div>
                <div className="truncate text-[12px] text-muted">{it.sub.name}</div>
                <div className={cn('num text-[12px]', st === 'late' ? 'text-late' : 'text-soon')}>
                  {shortDate(m.next_due_date)} {weekdayName(m.next_due_date!)} · {memberDueText(m, st)}
                </div>
              </div>
              <Button variant="primary" size="lg" className="h-12 shrink-0 flex-col justify-center gap-0 px-3.5 text-[13px] leading-tight sm:h-11 sm:flex-row sm:gap-1.5 sm:px-4" onClick={() => onPay(it)} aria-label={`${m.name} 已收款`}>
                <HandCoins className="size-4" />已收款
              </Button>
            </Card>
          )
        })}
      </div>
    </section>
  )
}
