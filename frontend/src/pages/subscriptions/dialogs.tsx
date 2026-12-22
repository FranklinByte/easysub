// 订阅页的几个弹窗：删除（需密码）、批量续费、组合管理
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, Eye, Package, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { api, ApiError, request } from '@/api/client'
import { qk, useBundles, useInvalidateSubscriptionData } from '@/api/hooks'
import type { Bundle, Subscription } from '@/api/types'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { Dialog, useConfirm } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { money } from '@/lib/format'
import { monthlyBase, runSequential } from './model'

function TargetList({ subs, max = 5 }: { subs: Subscription[]; max?: number }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-surface-2/60 p-1.5">
      {subs.slice(0, max).map((s) => (
        <div key={s.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
          <SubIcon icon={s.icon} name={s.name} size={26} />
          <span className="min-w-0 flex-1 truncate text-[14px] text-fg">{s.name}</span>
          <span className="num text-[13px] text-faint">{money(s.amount, s.currency)}</span>
        </div>
      ))}
      {subs.length > max && <div className="px-2 py-1 text-[13px] text-muted">……以及另外 {subs.length - max} 项</div>}
    </div>
  )
}

/** 删除订阅：后端要求输入登录密码确认。多项时先删第一项校验密码，再逐个删除其余。 */
export function DeleteDialog({ targets, onClose, onDeleted }: {
  targets: Subscription[]
  onClose: () => void
  onDeleted?: (ids: number[]) => void
}) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const invalidate = useInvalidateSubscriptionData()
  const del = (id: number, pw: string) => request(`/api/subscriptions/${id}`, { method: 'DELETE', body: { password: pw } })

  const m = useMutation({
    mutationFn: async () => {
      const [first, ...rest] = targets
      await del(first.id, password)
      const okIds = [first.id]
      setProgress(1)
      const failed: string[] = []
      for (const s of rest) {
        try { await del(s.id, password); okIds.push(s.id) } catch { failed.push(s.name) }
        setProgress(okIds.length + failed.length)
      }
      return { okIds, failed }
    },
    onSuccess: ({ okIds, failed }) => {
      if (failed.length) toast.error(`已删除 ${okIds.length} 项，${failed.length} 项失败：${failed.slice(0, 3).join('、')}`)
      else toast.success(targets.length === 1 ? `已删除「${targets[0].name}」` : `已删除 ${okIds.length} 个订阅`)
      invalidate()
      onDeleted?.(okIds)
      onClose()
    },
    onError: (e: Error) => {
      setProgress(null)
      setError(e instanceof ApiError && e.status === 403 ? '密码不正确，请重新输入' : e.message)
    },
  })

  if (!targets.length) return null
  const many = targets.length > 1
  return (
    <Dialog
      open
      onOpenChange={(o) => { if (!o && !m.isPending) onClose() }}
      title={many ? `删除 ${targets.length} 个订阅` : '删除订阅'}
      desc="删除后无法恢复，相关的提醒记录也会一并清除。"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={m.isPending}>取消</Button>
          <Button variant="danger" icon={<Trash2 className="size-4" />} loading={m.isPending} disabled={!password} onClick={() => m.mutate()}>
            {m.isPending && many && progress !== null ? `正在删除 ${progress}/${targets.length}` : '确认删除'}
          </Button>
        </>
      }
    >
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (password && !m.isPending) m.mutate() }}>
        <TargetList subs={targets} />
        <Field label="登录密码" htmlFor="del-pw" error={error} hint="为防止误删，需要输入你的登录密码">
          <Input id="del-pw" type="password" autoComplete="current-password" autoFocus value={password} invalid={!!error}
            onChange={(e) => { setPassword(e.target.value); setError('') }} />
        </Field>
      </form>
    </Dialog>
  )
}

/** 批量标记已续费（买断项目会跳过） */
export function BulkRenewDialog({ targets, onClose }: { targets: Subscription[]; onClose: () => void }) {
  const [mode, setMode] = useState<'due' | 'today'>('due')
  const [progress, setProgress] = useState(0)
  const invalidate = useInvalidateSubscriptionData()
  const recurring = targets.filter((s) => s.billing_type === 'recurring')
  const skipped = targets.length - recurring.length
  const m = useMutation({
    mutationFn: () => runSequential(recurring, (s) => api.post(`/api/subscriptions/${s.id}/renew`, { mode }), setProgress),
    onSuccess: ({ ok, fail, firstError }) => {
      if (fail) toast.error(`续费完成 ${ok} 项，失败 ${fail} 项${firstError ? `（${firstError}）` : ''}`)
      else toast.success(`已为 ${ok} 个订阅标记续费`)
      invalidate()
      onClose()
    },
  })
  const options = [
    { value: 'due' as const, title: '常规续费', desc: '从各自的原到期日往后加一个周期', icon: <CalendarClock /> },
    { value: 'today' as const, title: '从今天起算', desc: '从今天重新计算一个周期（保号卡、过期很久才续）', icon: <RotateCcw /> },
  ]
  return (
    <Dialog
      open
      onOpenChange={(o) => { if (!o && !m.isPending) onClose() }}
      title={`批量续费 ${recurring.length} 项`}
      desc={skipped ? `已跳过 ${skipped} 个一次性买断项目` : '选择续费方式后确认'}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={m.isPending}>取消</Button>
          <Button variant="primary" loading={m.isPending} disabled={!recurring.length} onClick={() => m.mutate()}>
            {m.isPending ? `正在续费 ${progress}/${recurring.length}` : '确认续费'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="space-y-2">
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => setMode(o.value)}
              className={cn('flex w-full items-start gap-3 rounded-[var(--radius-card)] border p-3 text-left transition-colors',
                mode === o.value ? 'border-accent bg-accent-soft' : 'border-line bg-surface-2 hover:border-line-strong')}
            >
              <span className={cn('mt-0.5 [&>svg]:size-[18px]', mode === o.value ? 'text-accent-strong' : 'text-muted')}>{o.icon}</span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-fg">{o.title}</span>
                <span className="mt-0.5 block text-[13px] text-muted">{o.desc}</span>
              </span>
            </button>
          ))}
        </div>
        {recurring.length > 0 ? <TargetList subs={recurring} /> : <p className="text-[14px] text-muted">选中的都是买断项目，无需续费。</p>}
      </div>
    </Dialog>
  )
}

/** 组合（捆绑包）管理：新建、删除、按组合筛选 */
export function BundlesDialog({ subs, base, onClose, onFilter }: {
  subs: Subscription[]
  base: string
  onClose: () => void
  onFilter: (bundleId: number) => void
}) {
  const bundles = useBundles()
  const qc = useQueryClient()
  const invalidate = useInvalidateSubscriptionData()
  const confirm = useConfirm()
  const [name, setName] = useState('')
  const [note, setNote] = useState('')

  const stats = useMemo(() => {
    const m = new Map<number, { n: number; monthly: number }>()
    for (const s of subs) {
      if (s.bundle_id == null) continue
      const g = m.get(s.bundle_id) || { n: 0, monthly: 0 }
      g.n++
      g.monthly += monthlyBase(s)
      m.set(s.bundle_id, g)
    }
    return m
  }, [subs])

  const create = useMutation({
    mutationFn: () => api.post<Bundle>('/api/bundles', { name: name.trim(), note: note.trim() || null }),
    onSuccess: (b) => {
      toast.success(`已创建组合「${b.name}」`)
      setName('')
      setNote('')
      qc.invalidateQueries({ queryKey: qk.bundles })
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const remove = async (b: Bundle) => {
    const n = stats.get(b.id)?.n ?? 0
    const ok = await confirm({
      title: `删除组合「${b.name}」？`,
      desc: n ? `其中 ${n} 个订阅会移出这个组合，订阅本身不受影响。` : '这个组合里还没有订阅。',
      confirmText: '删除组合',
      danger: true,
    })
    if (!ok) return
    try {
      await api.del(`/api/bundles/${b.id}`)
      toast.success(`已删除组合「${b.name}」`)
      qc.invalidateQueries({ queryKey: qk.bundles })
      invalidate()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '删除失败')
    }
  }

  const list = bundles.data || []
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }} title="组合" desc="把一起付费、一起续订的订阅归为一组，例如运营商合约、全家桶、同一家 VPS 商的多台机器。" size="md">
      <div className="space-y-4">
        <form
          className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
          onSubmit={(e) => { e.preventDefault(); if (name.trim()) create.mutate() }}
        >
          <Field><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="新组合名称" aria-label="新组合名称" maxLength={60} /></Field>
          <Field><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="说明（选填）" aria-label="组合说明" maxLength={120} /></Field>
          <Button type="submit" variant="primary" icon={<Plus className="size-4" />} loading={create.isPending} disabled={!name.trim()}>新建</Button>
        </form>
        {bundles.isLoading ? <p className="text-[14px] text-muted">正在加载…</p> : list.length === 0 ? (
          <EmptyState icon={<Package />} title="还没有组合" desc="也可以在编辑订阅时直接新建组合。" className="py-8" />
        ) : (
          <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line">
            {list.map((b) => {
              const st = stats.get(b.id)
              return (
                <div key={b.id} className="flex items-center gap-3 px-3 py-2.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-3 text-soft"><Package className="size-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-fg">{b.name}</div>
                    <div className="truncate text-[13px] text-muted">
                      {st ? `${st.n} 个订阅${st.monthly > 0 ? ` · 约 ${money(Math.round(st.monthly * 100) / 100, base)}/月` : ''}` : '暂无订阅'}
                      {b.note && <span className="text-faint"> · {b.note}</span>}
                    </div>
                  </div>
                  {st && (
                    <Button size="sm" variant="ghost" icon={<Eye className="size-3.5" />} onClick={() => { onFilter(b.id); onClose() }}>查看</Button>
                  )}
                  <Button size="icon-sm" variant="ghost" aria-label={`删除组合 ${b.name}`} className="text-muted hover:text-late" onClick={() => remove(b)}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </Dialog>
  )
}
