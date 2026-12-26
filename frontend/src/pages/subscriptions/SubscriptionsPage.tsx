import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowDownUp, Download, Ellipsis, FileUp, Inbox, ListChecks, Package, Plus, SearchX, TriangleAlert,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { api, download } from '@/api/client'
import { qk, useBundles, useCategories, useInvalidateSubscriptionData, usePaymentMethods, useSubscriptions } from '@/api/hooks'
import type { Subscription, User } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { RenewDialog } from '@/components/RenewDialog'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { useConfirm } from '@/components/ui/Dialog'
import { RateNote } from '@/components/RateNote'
import { EmptyState, Menu, PageHeader, Skeleton } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { displayName, money, round2 } from '@/lib/format'
import { isSim } from '@/pages/sims/model'
import { SimDialog } from '@/pages/sims/SimDialog'
import { BulkBar } from './BulkBar'
import { CsvImportDialog } from './CsvImport'
import { BulkRenewDialog, BundlesDialog, DeleteDialog } from './dialogs'
import { blankForm, formFromSub } from './formModel'
import { Segmented, ToggleButton } from './inputs'
import {
  activeFilterCount, applyBaseFilters, categoryOrder, compareSubs, countBy, countryKey, countryOptions, effectiveGroup, EMPTY_FILTERS, groupByCategory,
  groupByVendor, KIND_TABS, kindCounts, loadPrefs, monthlyBase, NONE_KEY, refValue, runSequential, savePrefs, statusBucket, statusCounts, STATUS_TABS,
  textValue, vendorKey, vendorOptions, type Filters, type KindFilter, type StatusFilter, type ViewPrefs,
} from './model'
import { carpoolHref, type SubHandlers } from './parts'
import type { ItemMode } from './SubItems'
import { SubList } from './SubList'
import { SubscriptionForm, type FormTarget } from './SubscriptionForm'
import { Toolbar } from './Toolbar'

export default function SubscriptionsPage() {
  const { user, updateMe } = useAuth()
  const base = user?.base_currency || 'CNY'
  const subsQ = useSubscriptions()
  const catsQ = useCategories()
  const paysQ = usePaymentMethods()
  const bundlesQ = useBundles()
  const qc = useQueryClient()
  const invalidate = useInvalidateSubscriptionData()
  const confirm = useConfirm()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const searchRef = useRef<HTMLInputElement>(null)

  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [prefs, setPrefsState] = useState<ViewPrefs>(loadPrefs)
  const [mode, setMode] = useState<ItemMode>('normal')
  const [selected, setSelected] = useState<Set<number>>(() => new Set())
  const [form, setForm] = useState<{ key: number; target: FormTarget } | null>(null)
  const [simForm, setSimForm] = useState<{ key: number; sim: Subscription } | null>(null)
  const [renewing, setRenewing] = useState<Subscription | null>(null)
  const [deleting, setDeleting] = useState<Subscription[] | null>(null)
  const [bulkRenew, setBulkRenew] = useState<Subscription[] | null>(null)
  const [bundlesOpen, setBundlesOpen] = useState(false)
  const [csvOpen, setCsvOpen] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)

  const all = useMemo(() => subsQ.data || [], [subsQ.data])
  const categories = useMemo(() => catsQ.data || [], [catsQ.data])
  const payments = paysQ.data || []
  const bundles = bundlesQ.data || []

  const setPrefs = (p: ViewPrefs) => { setPrefsState(p); savePrefs(p) }

  // ---------- 打开表单 ----------
  const formSeq = useRef(0)
  const openForm = useCallback((target: FormTarget) => setForm({ key: ++formSeq.current, target }), [])
  const openCreate = useCallback(() => openForm({ mode: 'create', initial: blankForm(base) }), [openForm, base])
  const openEdit = useCallback((s: Subscription) => {
    if (isSim(s)) setSimForm({ key: ++formSeq.current, sim: s })
    else openForm({ mode: 'edit', sub: s, initial: formFromSub(s) })
  }, [openForm])

  // ---------- URL 参数：?new=1 新建、?edit=<id> 编辑、?renew=<id> 续费、?status=late 筛选 ----------
  useEffect(() => {
    const isNew = params.get('new')
    const edit = params.get('edit')
    const renew = params.get('renew')
    const status = params.get('status') as StatusFilter | null
    if (!isNew && !edit && !renew && !status) return
    if ((edit || renew) && !subsQ.data) return // 等列表加载完
    const next = new URLSearchParams(params)
    if (isNew) { openCreate(); next.delete('new') }
    if (edit) {
      const s = subsQ.data!.find((x) => x.id === Number(edit))
      if (s) openEdit(s)
      else toast.error('找不到这个订阅，可能已被删除')
      next.delete('edit')
    }
    if (renew) {
      const s = subsQ.data!.find((x) => x.id === Number(renew))
      if (s && s.billing_type === 'recurring') setRenewing(s)
      next.delete('renew')
    }
    if (status) {
      if (STATUS_TABS.some((t) => t.value === status)) setFilters((f) => ({ ...f, status }))
      next.delete('status')
    }
    setParams(next, { replace: true })
  }, [params, setParams, subsQ.data, openCreate, openEdit])

  // ---------- 筛选 / 排序 / 分组 ----------
  const kinds = useMemo(() => kindCounts(all), [all])
  const showKindBar = kinds.sim > 0 || kinds.collect > 0
  const sims = useMemo(() => all.filter(isSim), [all])
  const baseFiltered = useMemo(() => applyBaseFilters(all, filters), [all, filters])
  const counts = useMemo(() => statusCounts(baseFiltered), [baseFiltered])
  const visible = useMemo(() => {
    const list = filters.status === 'all' ? baseFiltered : baseFiltered.filter((s) => statusBucket(s) === filters.status)
    return [...list].sort(compareSubs(prefs.sort, prefs.dir))
  }, [baseFiltered, filters.status, prefs.sort, prefs.dir])
  const catOrder = useMemo(() => categoryOrder(categories, user?.category_order), [categories, user?.category_order])
  const groupBy = effectiveGroup(prefs)
  const groups = useMemo(() => (
    groupBy === 'category' ? groupByCategory(visible, categories, catOrder) : groupBy === 'vendor' ? groupByVendor(visible) : null
  ), [groupBy, visible, categories, catOrder])

  // 商家、国家筛选只列出用到的值
  const vendorOpts = useMemo(() => vendorOptions(all), [all])
  const countryOpts = useMemo(() => countryOptions(all), [all])

  // 下拉筛选里的数字：在搜索+状态之内、除自己以外的其它下拉条件之内统计
  const refCounts = useMemo(() => {
    const listFor = (f: Filters) => applyBaseFilters(all, f).filter((s) => filters.status === 'all' || statusBucket(s) === filters.status)
    return {
      category: countBy(listFor({ ...filters, category: 'all' }), (s) => refValue(s.category_id)),
      payment: countBy(listFor({ ...filters, payment: 'all' }), (s) => refValue(s.payment_method_id)),
      bundle: countBy(listFor({ ...filters, bundle: 'all' }), (s) => refValue(s.bundle_id)),
      vendor: countBy(listFor({ ...filters, vendor: 'all' }), (s) => textValue(vendorKey(s.vendor))),
      country: countBy(listFor({ ...filters, country: 'all' }), (s) => textValue(countryKey(s.country))),
    }
  }, [all, filters])

  const summary = useMemo(() => {
    const monthly = all.reduce((n, s) => n + monthlyBase(s), 0)
    return {
      monthly,
      active: all.filter((s) => s.is_active).length,
      late: all.filter((s) => statusBucket(s) === 'late').length,
      soon: all.filter((s) => statusBucket(s) === 'soon').length,
    }
  }, [all])
  const visibleMonthly = useMemo(() => visible.reduce((n, s) => n + monthlyBase(s), 0), [visible])

  // 筛选变化后，不再可见的项目取消选中（避免批量操作作用到看不见的订阅）
  useEffect(() => {
    setSelected((prev) => {
      if (!prev.size) return prev
      const ids = new Set(visible.map((s) => s.id))
      const next = new Set([...prev].filter((id) => ids.has(id)))
      return next.size === prev.size ? prev : next
    })
  }, [visible])

  // ---------- 快捷键：/ 聚焦搜索，Esc 退出多选/排序 ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      const typing = t.closest('input,textarea,select,[contenteditable="true"]')
      if (document.querySelector('[role="dialog"]')) return
      if (e.key === '/' && !typing) { e.preventDefault(); searchRef.current?.focus() }
      else if (e.key === 'Escape' && !typing && mode !== 'normal') { setMode('normal'); setSelected(new Set()) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode])

  // ---------- 单项操作 ----------
  const setActive = async (s: Subscription, active: boolean, undo = true) => {
    try {
      await api.put(`/api/subscriptions/${s.id}`, { is_active: active })
      invalidate()
      toast.success(active ? `已恢复「${s.name}」` : `已停用「${s.name}」，不再提醒也不计入支出`, undo ? {
        action: { label: '撤销', onClick: () => { void setActive(s, !active, false) } },
      } : undefined)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '操作失败')
    }
  }

  const h: SubHandlers = {
    onEdit: openEdit,
    onRenew: setRenewing,
    onDuplicate: (s) => openForm({
      mode: 'create',
      title: `复制「${s.name}」`,
      fixedNext: true,
      initial: { ...formFromSub(s), name: `${s.name} 副本` },
    }),
    onToggleActive: (s) => setActive(s, !s.is_active),
    onDelete: (s) => setDeleting([s]),
    onCarpool: (s) => navigate(carpoolHref(s)),
  }

  // ---------- 排序模式 ----------
  const persistOrder = async (ids: number[]) => {
    await qc.cancelQueries({ queryKey: qk.subscriptions })
    qc.setQueryData<Subscription[]>(qk.subscriptions, (old) => old?.map((s) => {
      const i = ids.indexOf(s.id)
      return i >= 0 ? { ...s, sort: i } : s
    }))
    try {
      await api.post('/api/subscriptions/reorder', { ordered_ids: ids })
    } catch (e) {
      toast.error(e instanceof Error ? `顺序没保存上：${e.message}` : '顺序没保存上')
    } finally {
      invalidate()
    }
  }
  const groupIds = (key: string) => groups?.find((g) => g.key === key)?.items.map((s) => s.id) || []
  const onMoveSub = (key: string, id: number, dir: -1 | 1) => {
    const ids = groupIds(key)
    const i = ids.indexOf(id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    void persistOrder(ids)
  }
  const onDropSub = (key: string, from: number, to: number) => {
    const ids = groupIds(key)
    const i = ids.indexOf(from)
    const j = ids.indexOf(to)
    if (i < 0 || j < 0) return
    ids.splice(j, 0, ids.splice(i, 1)[0])
    void persistOrder(ids)
  }
  const onMoveGroup = async (key: string, dir: -1 | 1) => {
    const present = (groups || []).map((g) => g.key).filter((k) => k !== NONE_KEY)
    const i = present.indexOf(key)
    const j = i + dir
    if (i < 0 || j < 0 || j >= present.length) return
    ;[present[i], present[j]] = [present[j], present[i]]
    const rest = catOrder.filter((k) => k !== NONE_KEY && !present.includes(k))
    const ids = [...present, ...rest].map(Number)
    const prev = user?.category_order ?? null
    qc.setQueryData<User>(qk.me, (u) => (u ? { ...u, category_order: ids } : u))
    try {
      await updateMe({ category_order: ids })
    } catch (e) {
      qc.setQueryData<User>(qk.me, (u) => (u ? { ...u, category_order: prev } : u))
      toast.error(e instanceof Error ? `分类顺序没保存上：${e.message}` : '分类顺序没保存上')
    }
  }

  const enterReorder = () => {
    setFilters(EMPTY_FILTERS)
    setSelected(new Set())
    if (prefs.sort !== 'custom') setPrefs({ ...prefs, sort: 'custom', dir: 'asc' })
    setMode('reorder')
  }
  const enterSelect = () => {
    setSelected(new Set())
    setMode((m) => (m === 'select' ? 'normal' : 'select'))
  }
  const exitMode = () => { setMode('normal'); setSelected(new Set()) }

  // ---------- 多选与批量操作 ----------
  const selectedSubs = useMemo(() => all.filter((s) => selected.has(s.id)), [all, selected])
  const allVisibleSelected = visible.length > 0 && visible.every((s) => selected.has(s.id))
  const onSelect = (ids: number[], v: boolean) => setSelected((prev) => {
    const next = new Set(prev)
    for (const id of ids) if (v) next.add(id)
    else next.delete(id)
    return next
  })

  const runBulk = async (label: string, targets: Subscription[], fn: (s: Subscription) => Promise<unknown>) => {
    if (!targets.length) return toast.info('选中的项目已经是这个状态了')
    setBulkBusy(true)
    const tid = toast.loading(`${label} 0/${targets.length}`)
    try {
      const r = await runSequential(targets, fn, (d) => toast.loading(`${label} ${d}/${targets.length}`, { id: tid }))
      if (r.fail) toast.error(`完成 ${r.ok} 项，失败 ${r.fail} 项${r.firstError ? `：${r.firstError}` : ''}`, { id: tid })
      else toast.success(`已完成 ${r.ok} 项`, { id: tid })
    } finally {
      setBulkBusy(false)
      invalidate()
    }
  }
  const bulkActive = async (active: boolean) => {
    const targets = selectedSubs.filter((s) => s.is_active !== active)
    const ok = await confirm({
      title: `${active ? '启用' : '停用'}选中的 ${selectedSubs.length} 个订阅？`,
      desc: active ? '启用后恢复提醒，并计入支出统计。' : '停用后不再提醒，也不计入支出统计，随时可以恢复。',
      confirmText: active ? '启用' : '停用',
    })
    if (ok) await runBulk(active ? '正在启用' : '正在停用', targets, (s) => api.put(`/api/subscriptions/${s.id}`, { is_active: active }))
  }
  const bulkCategory = async (id: number | null) => {
    const c = categories.find((x) => x.id === id)
    const name = c ? displayName(c.name) : '未分类'
    const targets = selectedSubs.filter((s) => s.category_id !== id)
    const ok = await confirm({ title: `把选中的 ${selectedSubs.length} 个订阅移到「${name}」？`, confirmText: '移动' })
    if (ok) await runBulk('正在移动', targets, (s) => api.put(`/api/subscriptions/${s.id}`, { category_id: id }))
  }

  // ---------- 渲染 ----------
  const loading = subsQ.isLoading
  const hasFilters = !!filters.q || (filters.kind && filters.kind !== 'all') || filters.status !== 'all' || activeFilterCount(filters) > 0
  const exportCsv = async () => {
    try { await download('/api/subscriptions/export.csv', 'subscriptions.csv') } catch (e) { toast.error(e instanceof Error ? e.message : '导出失败') }
  }

  return (
    <div className={cn(mode === 'select' && 'pb-28 lg:pb-20')}>
      <PageHeader
        title="订阅"
        desc={loading ? '正在加载…' : (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>共 {all.length} 项{summary.active !== all.length ? `，${summary.active} 项在用` : ''}{summary.monthly > 0 && `，每月约付 ${money(Math.round(summary.monthly), base)}`}</span>
            <RateNote />
            {summary.late > 0 && (
              <button type="button" onClick={() => setFilters({ ...filters, status: 'late' })} className="inline-flex items-center gap-1.5 text-late hover:underline">
                <span className="size-1.5 rounded-full bg-late" />{summary.late} 项已过期
              </button>
            )}
            {summary.soon > 0 && (
              <button type="button" onClick={() => setFilters({ ...filters, status: 'soon' })} className="inline-flex items-center gap-1.5 text-soon hover:underline">
                <span className="size-1.5 rounded-full bg-soon" />{summary.soon} 项 7 天内续费
              </button>
            )}
          </span>
        )}
        actions={
          <>
            <Menu
              items={[
                { label: '导出 CSV', icon: <Download />, onSelect: exportCsv, disabled: !all.length },
                { label: '从 CSV 导入', icon: <FileUp />, onSelect: () => setCsvOpen(true) },
                'sep',
                { label: '管理组合', icon: <Package />, onSelect: () => setBundlesOpen(true) },
                { label: '调整顺序', icon: <ArrowDownUp />, onSelect: enterReorder, disabled: !all.length },
                { label: mode === 'select' ? '退出多选' : '多选 / 批量操作', icon: <ListChecks />, onSelect: enterSelect, disabled: !all.length },
              ]}
              trigger={<Button variant="secondary" size="icon" aria-label="更多操作"><Ellipsis className="size-4" /></Button>}
            />
            <div className="hidden sm:block">
              <ToggleButton active={mode === 'select'} icon={<ListChecks />} onClick={enterSelect} disabled={!all.length}>多选</ToggleButton>
            </div>
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={openCreate}>添加订阅</Button>
          </>
        }
      />

      {/* 工具栏：吸顶，长列表滚动时也能随时搜索 */}
      <div className="z-20 mb-3 bg-bg pb-3 lg:sticky lg:top-16 lg:-mt-7 lg:pt-5">
        {mode === 'reorder' ? (
          <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border border-accent/40 bg-accent-soft px-4 py-2.5">
            <ArrowDownUp className="size-4 shrink-0 text-accent-strong" />
            <div className="min-w-0 flex-1 text-[14px] text-fg">
              调整顺序：拖动订阅或用 ↑↓ 按钮移动，分类也可以上下移动。改动即时保存。
              <span className="hidden text-muted sm:inline">（只能在同一分类内调整）</span>
            </div>
            <Button size="sm" variant="primary" onClick={exitMode}>完成</Button>
          </div>
        ) : (
          <div className="space-y-3">
            {showKindBar && (
              <div className="flex flex-wrap items-center gap-2">
                <Segmented<KindFilter>
                  value={filters.kind || 'all'}
                  onChange={(k) => setFilters((f) => ({ ...f, kind: k }))}
                  options={KIND_TABS
                    .filter((t) => t.value === 'all' || t.value === 'service' || kinds[t.value] > 0)
                    .map((t) => ({ value: t.value, label: `${t.label} ${kinds[t.value]}` }))}
                />
              </div>
            )}
            <Toolbar
              ref={searchRef}
              filters={filters}
              onFilters={setFilters}
              counts={counts}
              refCounts={refCounts}
              prefs={prefs}
              onPrefs={setPrefs}
              categories={categories}
              payments={payments}
              bundles={bundles}
              vendors={vendorOpts}
              countries={countryOpts}
            />
          </div>
        )}
      </div>

      {loading ? (
        <Card className="divide-y divide-line">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3">
              <Skeleton className="size-9 rounded-[var(--radius-card)]" />
              <div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-40" /><Skeleton className="h-3 w-24" /></div>
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </Card>
      ) : subsQ.isError ? (
        <Card>
          <EmptyState icon={<TriangleAlert />} title="订阅列表加载失败" desc={subsQ.error instanceof Error ? subsQ.error.message : undefined}
            action={<Button onClick={() => subsQ.refetch()}>重试</Button>} />
        </Card>
      ) : all.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Inbox />}
            title="还没有订阅"
            desc="把会员、VPS、域名、保号卡都记下来，到期前提醒你续费或取消。"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="primary" icon={<Plus className="size-4" />} onClick={openCreate}>添加第一个订阅</Button>
                <Button icon={<FileUp className="size-4" />} onClick={() => setCsvOpen(true)}>从 CSV 导入</Button>
              </div>
            }
          />
        </Card>
      ) : visible.length === 0 ? (
        <Card>
          <EmptyState icon={<SearchX />} title="没有符合条件的订阅" desc={filters.q ? `没有找到和「${filters.q}」相关的订阅` : '换个筛选条件试试'}
            action={<Button onClick={() => setFilters(EMPTY_FILTERS)}>清除全部筛选</Button>} />
        </Card>
      ) : (
        <SubList
          items={visible}
          groups={groups}
          groupBy={groupBy}
          view={prefs.view}
          mode={mode}
          base={base}
          categories={categories}
          payments={payments}
          bundles={bundles}
          h={h}
          selected={selected}
          onSelect={onSelect}
          onMoveSub={onMoveSub}
          onDropSub={onDropSub}
          onMoveGroup={onMoveGroup}
          footer={
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted">
              <span>
                {hasFilters ? `筛选出 ${visible.length} / ${all.length} 项` : `共 ${visible.length} 项`}
                {visibleMonthly > 0 && <span className="num"> · 月均约 {money(round2(visibleMonthly), base)}</span>}
              </span>
              {hasFilters && mode !== 'reorder' && <button type="button" className="text-accent-strong hover:underline" onClick={() => setFilters(EMPTY_FILTERS)}>清除筛选</button>}
            </div>
          }
        />
      )}

      {mode === 'select' && (
        <BulkBar
          count={selected.size}
          visibleCount={visible.length}
          allVisibleSelected={allVisibleSelected}
          busy={bulkBusy}
          categories={categories}
          onToggleAll={() => onSelect(visible.map((s) => s.id), !allVisibleSelected)}
          onRenew={() => setBulkRenew(selectedSubs)}
          onActive={bulkActive}
          onCategory={bulkCategory}
          onDelete={() => setDeleting(selectedSubs)}
          onDone={exitMode}
        />
      )}

      {form && (
        <SubscriptionForm
          key={form.key}
          target={form.target}
          onClose={() => setForm(null)}
          onDelete={(s) => setDeleting([s])}
        />
      )}
      {simForm && (
        <SimDialog
          key={simForm.key}
          sim={simForm.sim}
          sims={sims}
          onClose={() => setSimForm(null)}
          onSaved={() => {}}
        />
      )}
      <RenewDialog key={renewing?.id} sub={renewing} onClose={() => setRenewing(null)} />
      {deleting && (
        <DeleteDialog
          targets={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={(ids) => {
            onSelect(ids, false)
            setForm((f) => (f && f.target.mode === 'edit' && ids.includes(f.target.sub.id) ? null : f))
          }}
        />
      )}
      {bulkRenew && <BulkRenewDialog targets={bulkRenew} onClose={() => setBulkRenew(null)} />}
      {bundlesOpen && (
        <BundlesDialog subs={all} base={base} onClose={() => setBundlesOpen(false)}
          onFilter={(id) => { setMode('normal'); setFilters({ ...EMPTY_FILTERS, bundle: `${id}` }) }} />
      )}
      {csvOpen && <CsvImportDialog onClose={() => setCsvOpen(false)} />}
    </div>
  )
}
