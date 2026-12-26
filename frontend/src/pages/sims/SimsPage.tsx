// 保号：各国手机卡（eSIM / 实体卡）的保号截止日、保号方法、费用和每次延长多久，到期前提醒你去保号。
// 每张卡就是一条 keep_action 有值的订阅，提醒、日历、仪表盘都和订阅共用。
import { BookOpen, Plus, Search, Smartphone, TriangleAlert, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { useKeepRules, useSubscriptions } from '@/api/hooks'
import type { Subscription } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Field'
import { EmptyState, PageHeader, Skeleton, Tabs } from '@/components/ui/misc'
import { countryName } from '@/lib/countries'
import { money, shortDate } from '@/lib/format'
import { useToday } from '@/lib/useToday'
import { DeleteDialog } from '@/pages/subscriptions/dialogs'
import { KeepDialog } from './KeepDialog'
import { KeepLogsDialog } from './KeepLogsDialog'
import { isSim, ruleFor, simSections, simStats, simStatus } from './model'
import { useInvalidateSims } from './parts'
import { RuleDialog, type RuleTarget } from './RuleDialog'
import { RulesSection } from './RulesSection'
import { SimCard, type SimHandlers } from './SimCard'
import { SimDialog } from './SimDialog'

export default function SimsPage() {
  const { user } = useAuth()
  const base = user?.base_currency || 'CNY'
  const subsQ = useSubscriptions()
  const rules = useKeepRules().data || []
  const invalidate = useInvalidateSims()
  const [params, setParams] = useSearchParams()
  const today = useToday()
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'all' | 'urgent' | 'ok' | 'forever' | 'paused'>('all')

  const [form, setForm] = useState<{ key: number; sim: Subscription | null } | null>(null)
  const [keeping, setKeeping] = useState<Subscription | null>(null)
  const [history, setHistory] = useState<Subscription | null>(null)
  const [deleting, setDeleting] = useState<Subscription | null>(null)
  const [ruling, setRuling] = useState<RuleTarget | null>(null)
  const [highlight, setHighlight] = useState<number | null>(null)
  const scrollTarget = useRef<number | null>(null)

  const sims = useMemo(() => (subsQ.data || []).filter(isSim), [subsQ.data])
  const stats = useMemo(() => simStats(sims, base, today), [sims, base, today])
  const tabCounts = useMemo(() => {
    const c = { all: sims.length, urgent: 0, ok: 0, forever: 0, paused: 0 }
    for (const s of sims) {
      const st = simStatus(s, today)
      if (st === 'lost' || st === 'late' || st === 'soon') c.urgent++
      else if (st === 'ok') c.ok++
      else if (st === 'forever') c.forever++
      else c.paused++
    }
    return c
  }, [sims, today])
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return sims.filter((s) => {
      if (tab !== 'all') {
        const st = simStatus(s, today)
        if (tab === 'urgent' && st !== 'lost' && st !== 'late' && st !== 'soon') return false
        if (tab === 'ok' && st !== 'ok') return false
        if (tab === 'forever' && st !== 'forever') return false
        if (tab === 'paused' && st !== 'paused' && st !== 'none') return false
      }
      if (!q) return true
      return [s.name, s.vendor, s.country, countryName(s.country), s.phone_number, s.notes, s.keep_detail]
        .some((v) => (v || '').toLowerCase().includes(q))
    })
  }, [sims, tab, query, today])
  const sections = useMemo(() => simSections(filtered, today), [filtered, today])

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
    onRule: (s, rule) => setRuling({ rule, country: s.country, vendor: s.vendor }),
  }

  const loading = subsQ.isLoading
  const jumpRules = () => document.getElementById('keep-rules')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const addBtn = (
    <>
      {rules.length > 0 && (
        <Button variant="secondary" icon={<BookOpen className="size-4" />} onClick={jumpRules}>
          保号规则（{rules.length}）
        </Button>
      )}
      <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setForm({ key: Date.now(), sim: null })} disabled={loading}>添加卡</Button>
    </>
  )
  const overdue = stats.late + stats.lost

  return (
    <div>
      <PageHeader
        title="保号"
        desc={loading ? '正在加载' : sims.length ? (
          <>
            {stats.cards} 张卡，{stats.countries} 个国家和地区。
            {overdue > 0 && <b className="text-soon">{overdue} 张已过期{stats.lost ? `，其中 ${stats.lost} 张过了宽限期` : ''}。</b>}
            {stats.next ? `下一张 ${stats.next.name}，${shortDate(stats.next.next_renewal_date)}截止。` : ''}
            {stats.yearlyCost > 0 && `保号一年约花 ${money(stats.yearlyCost, base)}。`}
          </>
        ) : '各国手机卡几号之前要充值或发短信，每保一次延长多久'}
        actions={addBtn}
      />

      {loading ? (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-80 rounded-[var(--radius-card)]" />)}</div>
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
          {sims.length >= 4 && (
            <div className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
              <Tabs
                value={tab}
                onChange={(v) => setTab(v as typeof tab)}
                items={[
                  { value: 'all', label: '全部', count: tabCounts.all },
                  { value: 'urgent', label: '要处理', count: tabCounts.urgent },
                  { value: 'ok', label: '有效期内', count: tabCounts.ok },
                  ...(tabCounts.forever ? [{ value: 'forever', label: '永久', count: tabCounts.forever }] : []),
                  ...(tabCounts.paused ? [{ value: 'paused', label: '其它', count: tabCounts.paused }] : []),
                ]}
              />
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
                <Input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜国家、运营商、号码…"
                  aria-label="搜索保号卡"
                  className="pr-8 pl-9 [&::-webkit-search-cancel-button]:hidden"
                />
                {query && (
                  <button type="button" aria-label="清空搜索" onClick={() => setQuery('')} className="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted hover:bg-surface-3 hover:text-fg">
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
          {sections.length === 0 ? (
            <Card className="mb-12">
              <EmptyState title="没有符合条件的保号卡" desc="换个搜索词或切换筛选试试" action={<Button onClick={() => { setQuery(''); setTab('all') }}>重置筛选</Button>} />
            </Card>
          ) : sections.map((sec) => (
            <section key={sec.key} className="mb-12" aria-label={sec.title}>
              <div className="mb-4 flex items-baseline gap-2.5">
                <h2 className="text-[22px] font-bold text-fg">{sec.title}</h2>
                <span className="text-[13px] text-muted">{sec.items.length} 张</span>
              </div>
              <div className="grid gap-x-6 gap-y-7 md:grid-cols-2 xl:grid-cols-3">
                {sec.items.map((s) => <SimCard key={s.id} sim={s} rule={ruleFor(s, rules)} base={base} today={today} highlight={highlight === s.id} h={h} />)}
              </div>
            </section>
          ))}
        </>
      )}

      {!loading && !subsQ.isError && <RulesSection rules={rules} sims={sims} onOpen={(rule) => setRuling({ rule })} onAdd={() => setRuling({})} />}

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
      {ruling && <RuleDialog target={ruling} onClose={() => setRuling(null)} />}
      {deleting && <DeleteDialog targets={[deleting]} onClose={() => setDeleting(null)} onDeleted={() => invalidate()} />}
    </div>
  )
}
