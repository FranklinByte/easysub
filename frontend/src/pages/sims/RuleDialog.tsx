// 一家运营商的保号规则：看（一句话 + 细则 + 出处），也可以改、删、新写
import { useMutation } from '@tanstack/react-query'
import { ExternalLink, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import type { KeepRule, KeepRuleInput } from '@/api/types'
import { CountryTag } from '@/components/CountryTag'
import { Button } from '@/components/ui/Button'
import { Dialog, useConfirm } from '@/components/ui/Dialog'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { todayYMD } from '@/lib/billing'
import { shortDate } from '@/lib/format'
import { CountryPicker } from '@/pages/subscriptions/inputs'
import { siteName } from './model'
import { useInvalidateRules } from './parts'

export interface RuleTarget {
  /** 已有的规则；没有就是新写 */
  rule?: KeepRule | null
  /** 新写时先填好的国家和运营商 */
  country?: string | null
  vendor?: string | null
}

export function RuleDialog({ target, onClose }: { target: RuleTarget; onClose: () => void }) {
  const { rule } = target
  const initial = {
    country: rule?.country ?? target.country ?? '', vendor: rule?.vendor ?? target.vendor ?? '', summary: rule?.summary ?? '',
    detail: rule?.detail ?? '', url: rule?.url ?? '', checked_on: rule ? rule.checked_on ?? '' : todayYMD(),
  }
  const [editing, setEditing] = useState(!rule)
  const [f, setF] = useState(initial)
  const invalidate = useInvalidateRules()
  const confirm = useConfirm()
  const set = (patch: Partial<typeof f>) => setF((p) => ({ ...p, ...patch }))

  const save = useMutation({
    mutationFn: () => {
      const body: KeepRuleInput = { ...f, country: f.country || null, detail: f.detail || null, url: f.url.trim() || null, checked_on: f.checked_on || null }
      return rule ? api.put<KeepRule>(`/api/keep-rules/${rule.id}`, body) : api.post<KeepRule>('/api/keep-rules', body)
    },
    onSuccess: () => { toast.success('规则已保存'); invalidate(); onClose() },
    onError: (e: Error) => toast.error(e.message),
  })
  const del = useMutation({
    mutationFn: () => api.del(`/api/keep-rules/${rule!.id}`),
    onSuccess: () => { toast.success('规则已删除'); invalidate(); onClose() },
    onError: (e: Error) => toast.error(e.message),
  })

  const submit = () => {
    if (!f.vendor.trim() || !f.summary.trim()) { toast.error('运营商和一句话规则要填'); return }
    if (f.url.trim() && !/^https?:\/\//i.test(f.url.trim())) { toast.error('出处要填 http:// 或 https:// 开头的网址'); return }
    save.mutate()
  }
  const dirty = JSON.stringify(f) !== JSON.stringify(initial)
  const leave = async () => {
    if (save.isPending) return
    if (editing && dirty && !(await confirm({ title: '放弃没保存的修改？', confirmText: '放弃修改', danger: true }))) return
    onClose()
  }
  const remove = async () => {
    if (await confirm({ title: `删除「${rule!.vendor}」的规则？`, desc: '只删规则，不影响手机卡和提醒。', confirmText: '删除', danger: true })) del.mutate()
  }

  if (!editing && rule) {
    return (
      <Dialog
        open
        onOpenChange={(o) => { if (!o) onClose() }}
        title={`${rule.vendor} 保号规则`}
        desc={<>{rule.country && <CountryTag value={rule.country} />}{rule.checked_on && <span className={rule.country ? 'ml-2' : ''}>{shortDate(rule.checked_on)}查的</span>}</>}
        size="md"
        footer={
          <>
            <Button variant="ghost" icon={<Trash2 className="size-4" />} loading={del.isPending} onClick={remove}>删除</Button>
            <div className="flex-1" />
            <Button variant="ghost" onClick={onClose}>关闭</Button>
            <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>修改</Button>
          </>
        }
      >
        <p className="text-[17px] leading-relaxed font-bold break-words text-fg">{rule.summary}</p>
        {rule.detail && <p className="mt-3 text-[15px] leading-[1.75] break-words whitespace-pre-wrap text-soft">{rule.detail}</p>}
        {rule.url && (
          <a href={rule.url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex max-w-full items-center gap-1.5 text-[14px] text-accent-strong hover:underline">
            <ExternalLink className="size-4 shrink-0" /><span className="truncate">出处：{siteName(rule.url)}</span>
          </a>
        )}
      </Dialog>
    )
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => { if (!o) void leave() }}
      title={rule ? '修改保号规则' : '写保号规则'}
      desc="国家和运营商对得上的手机卡，卡面会自动显示这条规则"
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={leave}>取消</Button>
          <Button variant="primary" loading={save.isPending} onClick={submit}>保存</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); submit() }} className="space-y-4" noValidate>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="国家/地区" htmlFor="rule-country"><CountryPicker id="rule-country" value={f.country} onChange={(v) => set({ country: v })} /></Field>
          <Field label="运营商" required htmlFor="rule-vendor"><Input id="rule-vendor" value={f.vendor} maxLength={128} autoComplete="off" onChange={(e) => set({ vendor: e.target.value })} placeholder="如 giffgaff" /></Field>
        </div>
        <Field label="一句话规则" required htmlFor="rule-summary" hint="多久之内要做一次什么，会显示在卡面上">
          <Input id="rule-summary" value={f.summary} maxLength={255} autoComplete="off" onChange={(e) => set({ summary: e.target.value })} placeholder="如 180 天内发一条收费短信或充值一次" />
        </Field>
        <Field label="细则" htmlFor="rule-detail" hint="哪些算、哪些不算，过期会怎样，大概花多少">
          <Textarea id="rule-detail" value={f.detail} rows={8} maxLength={5000} onChange={(e) => set({ detail: e.target.value })} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
          <Field label="出处" htmlFor="rule-url"><Input id="rule-url" type="url" value={f.url} maxLength={512} autoComplete="off" onChange={(e) => set({ url: e.target.value })} placeholder="https://" /></Field>
          <Field label="哪天查的" htmlFor="rule-checked"><Input id="rule-checked" type="date" max={todayYMD()} value={f.checked_on} onChange={(e) => set({ checked_on: e.target.value })} /></Field>
        </div>
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
    </Dialog>
  )
}
