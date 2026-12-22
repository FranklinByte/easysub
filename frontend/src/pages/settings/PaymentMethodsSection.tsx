import { useQueryClient } from '@tanstack/react-query'
import { CreditCard, Lock, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { qk, usePaymentMethods, useSubscriptions } from '@/api/hooks'
import type { PaymentMethod } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { Dialog, useConfirm } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { EmptyState, Skeleton, Tip } from '@/components/ui/misc'
import { displayName } from '@/lib/format'
import { EmojiPicker, Panel, errText } from './kit'

const PAY_EMOJI = ['💳', '🏦', '💰', '💵', '💴', '💶', '💷', '🪙', '📱', '🍎', '🅰️', '💬', '🅿️', '🏛️', '₿', '🎁', '🧾', '🔁', '🌐', '✈️', '🛒', '⭐', '🔒', '📦']

export function PaymentMethodsSection() {
  const methods = usePaymentMethods()
  const subs = useSubscriptions()
  const qc = useQueryClient()
  const confirm = useConfirm()
  const [creating, setCreating] = useState(false)

  const usage = useMemo(() => {
    const m = new Map<number, number>()
    for (const s of subs.data || []) if (s.payment_method_id != null) m.set(s.payment_method_id, (m.get(s.payment_method_id) || 0) + 1)
    return m
  }, [subs.data])

  const list = methods.data || []
  const custom = list.filter((p) => !p.is_system)
  const system = list.filter((p) => p.is_system)

  const remove = async (p: PaymentMethod) => {
    const n = usage.get(p.id) || 0
    const ok = await confirm({
      title: `删除付款方式「${displayName(p.name)}」？`,
      desc: n ? `有 ${n} 个订阅在用它，删除后这些订阅会显示为未设置付款方式。此操作不能撤销。` : '此操作不能撤销。',
      confirmText: '删除',
      danger: true,
    })
    if (!ok) return
    try {
      await api.del(`/api/payment-methods/${p.id}`)
      await qc.invalidateQueries({ queryKey: qk.paymentMethods })
      qc.invalidateQueries({ queryKey: qk.subscriptions })
      toast.success('付款方式已删除')
    } catch (err) {
      toast.error(errText(err, '删除失败'))
    }
  }

  return (
    <div className="space-y-5">
      <Panel
        icon={<CreditCard />}
        title="我的付款方式"
        desc="记录每个订阅用哪张卡或哪个账户付款，卡片到期或换卡时一查便知"
        action={<Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>新建付款方式</Button>}
      >
        {methods.isLoading ? (
          <div className="grid gap-2 sm:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-14" />)}</div>
        ) : custom.length === 0 ? (
          <EmptyState
            className="rounded-[var(--radius-card)] border border-dashed border-line py-8"
            icon={<CreditCard />}
            title="还没有自定义付款方式"
            desc="例如「招行信用卡 尾号 1234」「PayPal 主账号」，在订阅里选择后更容易对账"
          />
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {custom.map((p) => <MethodRow key={p.id} p={p} count={usage.get(p.id) || 0} onDelete={() => remove(p)} />)}
          </div>
        )}
      </Panel>

      <Panel icon={<Lock />} title="系统预置" desc="所有用户共用，不能删除">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {system.map((p) => <MethodRow key={p.id} p={p} count={usage.get(p.id) || 0} />)}
        </div>
      </Panel>

      <CreateDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  )
}

function MethodRow({ p, count, onDelete }: { p: PaymentMethod; count: number; onDelete?: () => void }) {
  return (
    <div className="group flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface-2/50 px-3 py-2.5 transition-colors hover:border-line-strong">
      <div className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-card)] bg-surface-3 text-[18px]">{p.icon || <CreditCard className="size-4 text-muted" />}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-fg">{displayName(p.name)}</div>
        <div className="text-[13px] text-muted">{count ? `${count} 个订阅` : '暂无订阅'}</div>
      </div>
      {onDelete && (
        <Tip content="删除">
          <Button variant="ghost" size="icon-sm" aria-label={`删除 ${p.name}`} onClick={onDelete} className="hover:bg-late-soft hover:text-late">
            <Trash2 className="size-3.5" />
          </Button>
        </Tip>
      )}
    </div>
  )
}

function CreateDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('💳')
  const [busy, setBusy] = useState(false)

  const close = () => { onClose(); setName(''); setIcon('💳') }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    setBusy(true)
    try {
      await api.post('/api/payment-methods', { name: n, icon: icon.trim() || null })
      await qc.invalidateQueries({ queryKey: qk.paymentMethods })
      toast.success('付款方式已创建')
      close()
    } catch (err) {
      toast.error(errText(err, '创建失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => { if (!o) close() }}
      title="新建付款方式"
      footer={
        <>
          <Button variant="ghost" onClick={close}>取消</Button>
          <Button variant="primary" type="submit" form="pm-form" loading={busy} disabled={!name.trim()}>创建</Button>
        </>
      }
    >
      <form id="pm-form" onSubmit={submit} className="space-y-5">
        <Field label="名称" required hint="可以带上卡号尾号，方便区分" htmlFor="pm-name">
          <div className="flex gap-2">
            <div className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-ctl)] border border-line bg-surface-2 text-[18px]">{icon || '·'}</div>
            <Input id="pm-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={64} placeholder="例如：招行信用卡 1234" autoFocus className="flex-1" />
          </div>
        </Field>
        <Field label="图标" hint="点选一个，或直接输入任意 Emoji" htmlFor="pm-icon">
          <div className="space-y-2">
            <Input id="pm-icon" value={icon} onChange={(e) => setIcon(e.target.value)} maxLength={16} className="w-24 text-center text-[18px]" />
            <EmojiPicker value={icon} onChange={setIcon} presets={PAY_EMOJI} />
          </div>
        </Field>
      </form>
    </Dialog>
  )
}
