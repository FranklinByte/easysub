// 保号：各国手机卡（eSIM / 实体卡）的保号截止日、保号方法、费用和每次延长多久，到期前提醒你去保号。
// 每张卡就是一条 keep_action 有值的订阅，提醒、日历、仪表盘都和订阅共用。
import { AlertTriangle, CalendarCheck, Coins, Plus, ShieldCheck, Smartphone, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { useSubscriptions } from '@/api/hooks'
import type { Subscription } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/Button'
import { Card, StatCard } from '@/components/ui/Card'
import { EmptyState, PageHeader, Skeleton } from '@/components/ui/misc'
import { todayYMD } from '@/lib/billing'
import { money, shortDate } from '@/lib/format'
import { DeleteDialog } from '@/pages/subscriptions/dialogs'
import { KeepDialog } from './KeepDialog'
import { KeepLogsDialog } from './KeepLogsDialog'
import { isSim, simSections, simStats } from './model'
import { useInvalidateSims } from './parts'
import { SimCard, type SimHandlers } from './SimCard'
import { SimDialog } from './SimDialog'

export default function SimsPage() {
  const { user } = useAuth()
  const base = user?.base_currency || 'CNY'
  const subsQ = useSubscriptions()
  const invalidate = useInvalidateSims()
  const [params, setParams] = useSearchParams()
  const today = todayYMD()

  const [form, setForm] = useState<{ key: number; sim: Subscription | null } | null>(null)
  const [keeping, setKeeping] = useState<Subscription | null>(null)
  const [history, setHistory] = useState<Subscription | null>(null)
  const [deleting, setDeleting] = useState<Subscription | null>(null)
  const [highlight, setHighlight] = useState<number | null>(null)
  const scrollTarget = useRef<number | null>(null)

  const sims = useMemo(() => (subsQ.data || []).filter(isSim), [subsQ.data])
  const sections = useMemo(() => simSections(sims, today), [sims, today])
  const stats = useMemo(() => simStats(sims, base, today), [sims, base, today])

  const focus = (id: number) => { scrollTarget.current = id; setHighlight(id) }

  // /sims?new=1 打开添加；/sims?sim=<id> 滚到这张卡
  useEffect(() => {
    if (!subsQ.data) return
    const next = new URLSearchParams(params)
    if (params.get('new')) {
      next.delete('new')
      setParams(next, { replace: true })
      setForm({ key: Date.now(), sim: null })
      return
    }
    const raw = params.get('sim')
    if (!raw) return
    next.delete('sim')
    setParams(next, { replace: true })
    const id = Number(raw)
    if (sims.some((s) => s.id === id)) focus(id)
    else toast.error('找不到这张卡，可能已被删除')
  }, [params, setParams, subsQ.data, sims])

  useEffect(() => {
    const id = scrollTarget.current
    if (id === null) return
    const el = document.getElementById(`sim-${id}`)
    if (!el) return
    scrollTarget.current = null
    requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  }, [sections, highlight])

  useEffect(() => {
    if (highlight === null) return
    const t = setTimeout(() => setHighlight(null), 2400)
    return () => clearTimeout(t)
  }, [highlight])

  const setActive = async (s: Subscription, active: boolean, undo = true) => {
    try {
      await api.put(`/api/subscriptions/${s.id}`, { is_active: active })
      invalidate()
      toast.success(active ? `「${s.name}」已重新启用` : `「${s.name}」已停用，不再提醒`, undo ? {
        action: { label: '撤销', onClick: () => { void setActive(s, !active, false) } },
      } : undefined)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '操作失败')
    }
  }

  const h: SimHandlers = {
    onKeep: setKeeping,
    onHistory: setHistory,
    onEdit: (s) => setForm({ key: Date.now(), sim: s }),
    onToggle: (s) => setActive(s, !s.is_active),
    onDelete: setDeleting,
  }

  const loading = subsQ.isLoading
  const addBtn = <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setForm({ key: Date.now(), sim: null })} disabled={loading}>添加卡</Button>
  const overdue = stats.late + stats.lost

  return (
    <div>
      <PageHeader
        title="保号"
        desc={loading ? '正在加载…' : (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>各国手机卡的保号截止日和保号方法，到期前提醒你去保号</span>
            {overdue > 0 && <span className="inline-flex items-center gap-1.5 text-late"><span className="size-1.5 rounded-full bg-late" />{overdue} 张已过期</span>}
          </span>
        )}
        actions={addBtn}
      />

      {loading ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[118px] rounded-2xl" />)}</div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-80 rounded-2xl" />)}</div>
        </div>
      ) : subsQ.isError ? (
        <Card>
          <EmptyState icon={<TriangleAlert />} title="加载失败" desc={(subsQ.error as Error | null)?.message} action={<Button onClick={() => subsQ.refetch()}>重试</Button>} />
        </Card>
      ) : sims.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Smartphone />}
            title="还没有保号卡"
            desc="把各国的手机卡（eSIM 或实体卡）记下来：几号之前要充值或发短信、每保一次延长多久、过期后多久回收。到期前会提醒你。"
            action={<Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setForm({ key: Date.now(), sim: null })}>添加第一张卡</Button>}
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatCard label="保号卡" value={stats.cards} icon={<Smartphone />} hint={stats.countries ? `${stats.countries} 个国家/地区` : '还没填国家'} />
            <StatCard
              label="14 天内要保号"
              value={stats.soon}
              icon={<ShieldCheck />}
              tone={stats.soon ? 'soon' : 'ok'}
              hint={stats.next ? `最近：${stats.next.name} · ${shortDate(stats.next.next_renewal_date)}` : '暂时没有'}
            />
            {overdue > 0 ? (
              <StatCard label="已过期" value={overdue} icon={<AlertTriangle />} tone="late"
                hint={stats.lost ? `其中 ${stats.lost} 张已过宽限期` : '都还在宽限期内，尽快保号'} />
            ) : (
              <StatCard label="已过期" value={0} icon={<CalendarCheck />} tone="ok" hint="全部在有效期内" />
            )}
            <StatCard label="每年保号花费" value={money(stats.yearlyCost, base)} icon={<Coins />} tone="info" hint="按每次费用和延长周期折算" />
          </div>

          {!sections.some((s) => s.key === 'todo') && (
            <div className="mt-6 flex items-center gap-2.5 rounded-[var(--radius-card)] border border-line bg-surface px-4 py-3 text-[13px] text-muted">
              <CalendarCheck className="size-4 shrink-0 text-ok" />14 天内没有要保号的卡，一切正常
            </div>
          )}
          {sections.map((sec) => (
            <section key={sec.key} className="mt-7" aria-label={sec.title}>
              <div className="mb-2.5 flex items-baseline gap-2 px-1">
                <h2 className="text-[15px] font-semibold text-fg">{sec.title}</h2>
                <span className="text-[12.5px] text-muted">{sec.items.length} 张</span>
              </div>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {sec.items.map((s) => <SimCard key={s.id} sim={s} base={base} today={today} highlight={highlight === s.id} h={h} />)}
              </div>
            </section>
          ))}
        </>
      )}

      {form && (
        <SimDialog
          key={form.key}
          sim={form.sim}
          sims={sims}
          onClose={() => setForm(null)}
          onSaved={(s) => { if (!form.sim) focus(s.id) }}
        />
      )}
      <KeepDialog key={keeping?.id ?? 'none'} sim={keeping} onClose={() => setKeeping(null)} />
      {history && (
        <KeepLogsDialog
          sim={history}
          onClose={() => setHistory(null)}
          onKeep={(s) => { setHistory(null); setKeeping(s) }}
        />
      )}
      {deleting && <DeleteDialog targets={[deleting]} onClose={() => setDeleting(null)} onDeleted={() => invalidate()} />}
    </div>
  )
}
