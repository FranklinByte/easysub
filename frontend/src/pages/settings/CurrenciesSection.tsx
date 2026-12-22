import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Coins, Plus, RefreshCw, Search, Sparkles, Trash2, TrendingUp } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { qk, useCurrencies, useInvalidateSubscriptionData, useSubscriptions } from '@/api/hooks'
import type { Currency } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/Button'
import { Dialog, useConfirm } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { Badge, EmptyState, Skeleton, Tip } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { dateTime } from '@/lib/format'
import { Notice, Panel, cnName, errText } from './kit'

interface RateTable {
  base: string
  updated_at: string | null
  items: { code: string; name: string; symbol: string; per_unit_in_base: number }[]
}
interface Rates {
  base: string
  updated_at: string | null
  rates: Record<string, number>
}

const RATE_TABLE_KEY = ['currencies', 'rate-table']
const RATES_KEY = ['currencies', 'rates']

function fmtRate(v: number) {
  if (!Number.isFinite(v)) return '—'
  if (v >= 100) return v.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
  if (v >= 1) return v.toLocaleString('zh-CN', { maximumFractionDigits: 4 })
  return v.toPrecision(4).replace(/0+$/, '').replace(/\.$/, '')
}

export function CurrenciesSection() {
  return (
    <div className="space-y-5">
      <RatesPanel />
      <CustomCurrenciesPanel />
    </div>
  )
}

function RatesPanel() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const invalidateSubs = useInvalidateSubscriptionData()
  const table = useQuery({ queryKey: RATE_TABLE_KEY, queryFn: () => api.get<RateTable>('/api/currencies/rate-table') })
  const [refreshing, setRefreshing] = useState(false)
  const [kw, setKw] = useState('')
  const autoTried = useRef(false)

  // 和旧版一样：打开页面时如果汇率超过 12 小时没更新，后台自动联网刷新一次
  useEffect(() => {
    if (autoTried.current) return
    autoTried.current = true
    api.post<{ refreshed?: boolean }>('/api/currencies/rates/auto-refresh')
      .then((r) => {
        if (r?.refreshed) {
          qc.invalidateQueries({ queryKey: ['currencies'] })
          invalidateSubs()
        }
      })
      .catch(() => {})
  }, [qc, invalidateSubs])

  const refresh = async () => {
    setRefreshing(true)
    try {
      const r = await api.post<{ updated: number }>('/api/currencies/rates/refresh')
      await qc.invalidateQueries({ queryKey: ['currencies'] })
      invalidateSubs()
      toast.success(`汇率已更新（${r.updated} 种货币）`)
    } catch (err) {
      toast.error(errText(err, '汇率刷新失败'))
    } finally {
      setRefreshing(false)
    }
  }

  const base = table.data?.base || user?.base_currency || 'CNY'
  const items = useMemo(() => {
    const q = kw.trim().toLowerCase()
    const list = table.data?.items || []
    return q ? list.filter((i) => i.code.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)) : list
  }, [table.data, kw])
  const noData = table.data && !table.data.updated_at

  return (
    <Panel
      icon={<TrendingUp />}
      tone="info"
      title="汇率"
      desc={
        <>
          1 单位外币折合多少 <b className="font-medium text-soft">{base}</b>（你的基准货币）
          {table.data?.updated_at && <> · 更新于 {dateTime(table.data.updated_at)}</>}
          <span className="hidden sm:inline"> · 服务器每天 4:00 自动更新</span>
        </>
      }
      action={<Button icon={<RefreshCw className={cn('size-4', refreshing && 'animate-spin')} />} disabled={refreshing} onClick={refresh}>立即更新</Button>}
    >
      {noData && (
        <Notice tone="soon" icon={<RefreshCw />} title="还没有汇率数据" className="mb-4">
          目前外币金额按 1:1 计算，统计会不准。点右上角「立即更新」从网络获取最新汇率（服务器需要能访问外网）。
        </Notice>
      )}
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
        <Input value={kw} onChange={(e) => setKw(e.target.value)} placeholder="搜索货币代码或名称" className="pl-9" aria-label="搜索货币" />
      </div>
      {table.isLoading ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-[62px]" />)}</div>
      ) : items.length === 0 ? (
        <p className="py-6 text-center text-[14px] text-muted">{kw ? '没有匹配的货币' : '暂无汇率数据'}</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
          {items.map((r) => (
            <Tip key={r.code} content={`1 ${r.code} ≈ ${r.per_unit_in_base} ${base}`}>
              <div className="min-w-0 cursor-default rounded-[var(--radius-card)] border border-line bg-surface-2/50 px-3 py-2.5 transition-colors hover:border-line-strong">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-[14px] font-semibold text-fg">{r.code}</span>
                  <span className="truncate text-[13px] text-faint">{r.symbol}</span>
                </div>
                <div className="truncate text-[13px] text-muted">{cnName(r.name)}</div>
                <div className={cn('num mt-1 truncate text-[14px]', noData ? 'text-faint' : 'text-soft')}>
                  = {fmtRate(r.per_unit_in_base)} <span className="text-[12px] text-faint">{base}</span>
                </div>
              </div>
            </Tip>
          ))}
        </div>
      )}
    </Panel>
  )
}

function CustomCurrenciesPanel() {
  const currencies = useCurrencies()
  const subs = useSubscriptions()
  const qc = useQueryClient()
  const invalidateSubs = useInvalidateSubscriptionData()
  const confirm = useConfirm()
  const [creating, setCreating] = useState(false)

  const all = currencies.data || []
  const custom = all.filter((c) => c.is_custom)
  const builtin = all.filter((c) => !c.is_custom).sort((a, b) => a.code.localeCompare(b.code))

  const remove = async (c: Currency) => {
    const n = (subs.data || []).filter((s) => s.currency === c.code).length
    const ok = await confirm({
      title: `删除自定义货币 ${c.code}？`,
      desc: n ? `有 ${n} 个订阅用 ${c.code} 计价，删除后它们无法再折算成基准货币，统计会不准。此操作不能撤销。` : '此操作不能撤销。',
      confirmText: '删除',
      danger: true,
    })
    if (!ok) return
    try {
      await api.del(`/api/currencies/${encodeURIComponent(c.code)}`)
      await qc.invalidateQueries({ queryKey: qk.currencies })
      invalidateSubs()
      toast.success(`已删除 ${c.code}`)
    } catch (err) {
      toast.error(errText(err, '删除失败'))
    }
  }

  return (
    <>
      <Panel
        icon={<Coins />}
        title="自定义货币"
        desc="记录积分、点券或列表里没有的小众货币，可以手动指定汇率"
        action={<Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>添加货币</Button>}
      >
        {currencies.isLoading ? (
          <Skeleton className="h-14" />
        ) : custom.length === 0 ? (
          <EmptyState className="rounded-[var(--radius-card)] border border-dashed border-line py-8" icon={<Sparkles />} title="还没有自定义货币" desc="内置货币不够用时再添加，例如「AIP 积分」「游戏点券」" />
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {custom.map((c) => (
              <div key={c.code} className="flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface-2/50 px-3 py-2.5">
                <div className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-card)] bg-accent-soft text-[14px] font-semibold text-accent-strong">{c.symbol || c.code.slice(0, 1)}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[14px] font-semibold text-fg">{c.code}</span>
                    <Badge tone="accent">自定义</Badge>
                  </div>
                  <div className="truncate text-[13px] text-muted">{c.name}</div>
                </div>
                <Tip content="删除">
                  <Button variant="ghost" size="icon-sm" aria-label={`删除 ${c.code}`} onClick={() => remove(c)} className="hover:bg-late-soft hover:text-late"><Trash2 className="size-3.5" /></Button>
                </Tip>
              </div>
            ))}
          </div>
        )}

        {builtin.length > 0 && (
          <div className="mt-5">
            <div className="mb-2 text-[13px] text-faint">内置 {builtin.length} 种货币</div>
            <div className="flex flex-wrap gap-1.5">
              {builtin.map((c) => (
                <Tip key={c.code} content={`${cnName(c.name)}${c.symbol ? ` · ${c.symbol}` : ''}`}>
                  <span className="cursor-default rounded-md border border-line bg-surface-2/60 px-2 py-0.5 font-mono text-[13px] text-soft">{c.code}</span>
                </Tip>
              ))}
            </div>
          </div>
        )}
      </Panel>

      <CreateCurrencyDialog open={creating} onClose={() => setCreating(false)} existing={all.map((c) => c.code)} />
    </>
  )
}

function CreateCurrencyDialog({ open, onClose, existing }: { open: boolean; onClose: () => void; existing: string[] }) {
  const qc = useQueryClient()
  const invalidateSubs = useInvalidateSubscriptionData()
  const rates = useQuery({ queryKey: RATES_KEY, queryFn: () => api.get<Rates>('/api/currencies/rates'), enabled: open })
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [symbol, setSymbol] = useState('')
  const [rate, setRate] = useState('')
  const [busy, setBusy] = useState(false)

  const close = () => { onClose(); setCode(''); setName(''); setSymbol(''); setRate('') }
  const sysBase = rates.data?.base || 'USD'
  const dup = !!code && existing.includes(code)
  const badCode = !!code && !/^[A-Z0-9]{2,8}$/.test(code)
  const rateNum = rate.trim() === '' ? null : Number(rate)
  const badRate = rateNum !== null && (!Number.isFinite(rateNum) || rateNum <= 0)
  const canSubmit = !!code && !!name.trim() && !dup && !badCode && !badRate

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setBusy(true)
    try {
      await api.post('/api/currencies', { code, name: name.trim(), symbol: symbol.trim(), rate_to_base: rateNum })
      await qc.invalidateQueries({ queryKey: ['currencies'] })
      invalidateSubs()
      toast.success(`已添加 ${code}`)
      close()
    } catch (err) {
      toast.error(errText(err, '添加失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => { if (!o) close() }}
      title="添加自定义货币"
      footer={
        <>
          <Button variant="ghost" onClick={close}>取消</Button>
          <Button variant="primary" type="submit" form="cur-form" loading={busy} disabled={!canSubmit}>添加</Button>
        </>
      }
    >
      <form id="cur-form" onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[140px_minmax(0,1fr)]">
          <Field label="代码" required htmlFor="cur-code" error={dup ? '已存在' : badCode ? '2–8 位字母或数字' : undefined} hint="例如 PTS">
            <Input id="cur-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s/g, ''))} maxLength={8} autoFocus className="font-mono uppercase" invalid={dup || badCode} />
          </Field>
          <Field label="名称" required htmlFor="cur-name">
            <Input id="cur-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={64} placeholder="例如：航司里程" />
          </Field>
        </div>
        <Field label="符号" hint="显示在金额前面，可留空" htmlFor="cur-symbol">
          <Input id="cur-symbol" value={symbol} onChange={(e) => setSymbol(e.target.value)} maxLength={8} placeholder="例如：P" className="w-32" />
        </Field>
        <Field
          label="汇率（可选）"
          htmlFor="cur-rate"
          error={badRate ? '请输入大于 0 的数字' : undefined}
          hint={`汇率以 ${sysBase} 为中转保存：填 1 ${sysBase} 能换多少 ${code || '这种货币'}。不填则按 1:1 折算。`}
        >
          <div className="flex items-center gap-2">
            <span className="num shrink-0 text-[14px] text-muted">1 {sysBase} =</span>
            <Input id="cur-rate" type="number" inputMode="decimal" min={0} step="any" value={rate} onChange={(e) => setRate(e.target.value)} className="num min-w-0 flex-1" invalid={badRate} />
            <span className="shrink-0 font-mono text-[14px] text-muted">{code || '—'}</span>
          </div>
        </Field>
      </form>
    </Dialog>
  )
}
