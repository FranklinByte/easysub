// 车队：和车友合租的订阅（母号）。每个车友有自己的车费、周期和下次缴费日，到期提醒你去收；每笔收款都有记录。
import { CarFront, HandCoins, Plus, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { useMembers, useSubscriptions } from '@/api/hooks'
import type { ShareMember, Subscription } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { RenewDialog } from '@/components/RenewDialog'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { useConfirm } from '@/components/ui/Dialog'
import { Badge, EmptyState, PageHeader, Skeleton } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { cycleSuffix, daysText, money, shortDate } from '@/lib/format'
import { useToday } from '@/lib/useToday'
import { FleetCard, type MemberHandlers } from './FleetCard'
import { useInvalidateMembers } from './hooks'
import { MemberDialog, type MemberTarget } from './MemberDialog'
import { MessageLinks } from './MemberLinks'
import { buildFleets, carpoolStats, fleetCandidates, isPending, memberStatus, round2 } from './model'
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
  const today = useToday()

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
  const candidates = useMemo(() => fleetCandidates(subs, members), [subs, members])
  const pending = useMemo(() => {
    const out: { member: ShareMember; sub: Subscription; late: boolean }[] = []
    for (const f of fleets) {
      if (!f.sub.is_active) continue
      for (const m of f.active) {
        if (!isPending(m, today)) continue
        out.push({ member: m, sub: f.sub, late: memberStatus(m, today) === 'late' })
      }
    }
    return out.sort((a, b) => (a.member.next_due_date || '').localeCompare(b.member.next_due_date || ''))
  }, [fleets, today])

  function focusFleet(id: number) {
    scrollTarget.current = id
    setHighlight(id)
  }

  const openAdd = (sub: Subscription) => setMemberForm({ key: Date.now(), target: { mode: 'create', sub } })
  const openAddVacant = (sub: Subscription) => setMemberForm({ key: Date.now(), target: { mode: 'create', sub, vacant: true } })
  const openEdit = (member: ShareMember, sub: Subscription) => setMemberForm({ key: Date.now(), target: { mode: 'edit', sub, member } })

  // ---------- /carpool?new=1 新建车队；/carpool?sub=<id> 滚到这个母号并高亮 ----------
  useEffect(() => {
    const isNew = params.get('new')
    const raw = params.get('sub')
    if (!isNew && !raw) return
    if (raw && (!subsQ.data || !membersQ.data)) return
    const next = new URLSearchParams(params)
    if (isNew) {
      next.delete('new')
      setParams(next, { replace: true })
      setPicking(true)
      return
    }
    const id = Number(raw)
    next.delete('sub')
    setParams(next, { replace: true })
    const sub = subsQ.data!.find((s) => s.id === id)
    if (!sub) { toast.error('找不到这个订阅，可能已被删除'); return }
    if (!membersQ.data!.some((m) => m.subscription_id === id)) {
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
        desc={loading ? '正在加载' : fleets.length ? (
          <>
            {stats.activeMembers} 人在车{stats.vacantSeats > 0 && `，还空 ${stats.vacantSeats} 个位`}。每月收 {money(stats.monthlyIncome, base)}，付 {money(stats.monthlyCost, base)}，
            {stats.monthlyIncome >= stats.monthlyCost ? `剩 ${money(round2(stats.monthlyIncome - stats.monthlyCost), base)}` : `自己出 ${money(round2(stats.monthlyCost - stats.monthlyIncome), base)}`}。
            {stats.overdueCount > 0 && <b className="text-soon"> {stats.overdueCount} 人逾期没交，共 {money(stats.overdueAmount, base)}。</b>}
          </>
        ) : '和别人合租的订阅：谁坐哪个位，车费多少，哪天该交'}
        actions={newFleet}
      />

      {loading ? (
        <div className="space-y-6">
          {[0, 1].map((i) => <Skeleton key={i} className="h-72 rounded-[var(--radius-card)]" />)}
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
          {pending.length > 0 && (
            <section aria-label="近期应收" className="mb-10 border-t-[3px] border-soon pt-4">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-[19px] font-bold text-fg">
                  近期应收
                  <span className="ml-2 text-[14px] font-normal text-muted">
                    {pending.length} 位车友（含逾期和 7 天内）
                  </span>
                </h2>
              </div>
              <ul className="divide-y divide-line border-y border-line">
                {pending.map(({ member: m, sub: s, late }) => (
                  <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="truncate text-[15px] font-medium text-fg">{m.name}</span>
                        <button type="button" onClick={() => focusFleet(s.id)} className="text-[13px] text-muted underline-offset-2 hover:text-fg hover:underline">
                          {s.name}
                        </button>
                        <Badge tone={late ? 'late' : 'soon'} dot>{daysText(m.next_due_date)}</Badge>
                        {m.next_due_date && <span className="num text-[13px] text-faint">{shortDate(m.next_due_date)}</span>}
                      </div>
                      <MessageLinks m={m} className="mt-0.5 text-[13px]" />
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className={cn('num text-[17px] font-semibold', late ? 'text-late' : 'text-ok')}>
                        +{money(m.amount, m.currency)}
                      </span>
                      <Button size="sm" variant={late ? 'primary' : 'secondary'} icon={<HandCoins className="size-3.5" />} onClick={() => h.onPay(m, s)}>
                        标记已收
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="space-y-14">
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
