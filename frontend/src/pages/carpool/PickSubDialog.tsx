// 新建车队：先选一个还没有车友的订阅当母号，再添加第一位车友；没有母号要付的，直接建一个「只收款」的项目
import { Plus, Search, SearchX } from 'lucide-react'
import { useMutation } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { useInvalidateSubscriptionData } from '@/api/hooks'
import type { Subscription } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Input } from '@/components/ui/Field'
import { Badge, EmptyState } from '@/components/ui/misc'
import { cycleSuffix, money, shortDate } from '@/lib/format'

export function PickSubDialog({ candidates, onPick, onClose }: {
  candidates: Subscription[]
  onPick: (s: Subscription) => void
  onClose: () => void
}) {
  const [q, setQ] = useState('')
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase()
    if (!k) return candidates
    return candidates.filter((s) => [s.name, s.plan, s.vendor, s.remark].some((v) => v?.toLowerCase().includes(k)))
  }, [candidates, q])

  // 只收款的项目：自己不用付钱（如帮朋友代付的上网费），起个名字就能建
  const { user } = useAuth()
  const invalidate = useInvalidateSubscriptionData()
  const [name, setName] = useState('')
  const create = useMutation({
    mutationFn: () => api.post<Subscription>('/api/subscriptions', { name: name.trim(), billing_type: 'collect', currency: user?.base_currency || 'CNY' }),
    onSuccess: (s) => { invalidate(); onPick(s) },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <Dialog
      open
      onOpenChange={(o) => { if (!o) onClose() }}
      title="新建车队"
      desc="选一个和别人合租的订阅当母号，接着添加第一位车友。只收钱、没有母号要付的，在最下面建"
      size="md"
      footer={
        <>
          <Link to="/subscriptions?new=1" className="mr-auto"><Button variant="ghost" icon={<Plus className="size-4" />}>新建订阅</Button></Link>
          <Button variant="ghost" onClick={onClose}>取消</Button>
        </>
      }
    >
      {candidates.length === 0 ? (
        <EmptyState
          className="py-8"
          icon={<SearchX />}
          title="没有可选的订阅"
          desc="所有订阅都已经有车友了。先新建一个订阅（如 ChatGPT Team 母号），再回来组车队。"
          action={<Link to="/subscriptions?new=1"><Button variant="primary" icon={<Plus className="size-4" />}>新建订阅</Button></Link>}
        />
      ) : (
        <>
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索订阅名称、套餐" className="pl-9" aria-label="搜索订阅" autoFocus />
          </div>
          {shown.length === 0 ? (
            <p className="py-8 text-center text-[14px] text-muted">没有找到「{q}」，可以新建一个订阅</p>
          ) : (
            <ul className="-mx-2 space-y-0.5">
              {shown.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => onPick(s)}
                    className="flex w-full items-center gap-3 rounded-[var(--radius-card)] px-2 py-2 text-left transition-colors hover:bg-surface-2 focus-visible:bg-surface-2"
                  >
                    <SubIcon icon={s.icon} name={s.name} size={34} className={!s.is_active ? 'opacity-50 grayscale' : undefined} />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className={s.is_active ? 'truncate text-sm font-medium text-fg' : 'truncate text-sm font-medium text-muted'}>{s.name}</span>
                        {!s.is_active && <Badge tone="muted">已停用</Badge>}
                      </span>
                      <span className="block truncate text-[13px] text-muted">
                        {[s.plan, s.billing_type === 'recurring' && s.next_renewal_date ? `下次续费 ${shortDate(s.next_renewal_date)}` : s.billing_type === 'one_time' ? '买断' : s.billing_type === 'collect' ? '只收款' : null].filter(Boolean).join(' · ') || '—'}
                      </span>
                    </span>
                    <span className="num shrink-0 text-right text-[14px] text-soft">
                      {s.billing_type !== 'collect' && money(s.amount, s.currency)}
                      {s.billing_type === 'recurring' && <span className="text-[12px] text-faint">{cycleSuffix(s.cycle, s.cycle_count)}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <form
        className="mt-4 border-t border-line pt-4"
        onSubmit={(e) => { e.preventDefault(); if (name.trim() && !create.isPending) create.mutate() }}
      >
        <label htmlFor="collect-name" className="block text-[14px] font-medium text-fg">只收款，没有母号要付</label>
        <p className="mt-0.5 mb-2 text-[13px] text-muted">比如帮朋友代付的上网费：自己不用续费，只按期向对方收钱</p>
        <div className="flex gap-2">
          <Input id="collect-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="起个名字，如 朋友上网费" maxLength={60} className="min-w-0 flex-1" />
          <Button type="submit" variant="secondary" loading={create.isPending} disabled={!name.trim()}>新建并加人</Button>
        </div>
      </form>
    </Dialog>
  )
}
