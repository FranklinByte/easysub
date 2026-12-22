import { useQueryClient } from '@tanstack/react-query'
import { BellOff, CalendarSync, Wallet } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { useCurrencies, useDashboard, useInvalidateSubscriptionData } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/Button'
import { Field, Input, NativeSelect } from '@/components/ui/Field'
import { cn } from '@/lib/cn'
import { currencySymbol, money } from '@/lib/format'
import { Panel, cnName, errText } from './kit'

export function PreferencesSection() {
  return (
    <div className="space-y-5">
      <CurrencyBudgetCard />
      <RelatedCard />
    </div>
  )
}

function CurrencyBudgetCard() {
  const { user, updateMe } = useAuth()
  const currencies = useCurrencies()
  const dash = useDashboard()
  const qc = useQueryClient()
  const invalidateSubs = useInvalidateSubscriptionData()
  const [savingBase, setSavingBase] = useState(false)
  const [budget, setBudget] = useState(user?.monthly_budget != null ? String(user.monthly_budget) : '')
  const [savingBudget, setSavingBudget] = useState(false)

  useEffect(() => {
    setBudget(user?.monthly_budget != null ? String(user.monthly_budget) : '')
  }, [user?.monthly_budget])

  const base = user?.base_currency || 'CNY'
  const options = useMemo(() => {
    const list = [...(currencies.data || [])]
    // 常用的放前面
    const top = ['CNY', 'USD', 'EUR', 'HKD', 'JPY', 'GBP']
    list.sort((a, b) => {
      const ia = top.indexOf(a.code), ib = top.indexOf(b.code)
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
      return a.code.localeCompare(b.code)
    })
    if (!list.some((c) => c.code === base)) list.unshift({ code: base, name: base, symbol: '', is_custom: false })
    return list
  }, [currencies.data, base])

  const changeBase = async (code: string) => {
    if (code === base) return
    setSavingBase(true)
    try {
      await updateMe({ base_currency: code })
      invalidateSubs()
      qc.invalidateQueries({ queryKey: ['currencies', 'rate-table'] })
      toast.success(`基准货币已改为 ${code}`)
    } catch (err) {
      toast.error(errText(err, '保存失败'))
    } finally {
      setSavingBase(false)
    }
  }

  const parsed = budget.trim() === '' ? null : Number(budget)
  const invalid = parsed !== null && (!Number.isFinite(parsed) || parsed < 0)
  const nextBudget = parsed ? parsed : null // 0 或留空 = 不设预算
  const budgetDirty = !invalid && (nextBudget ?? null) !== (user?.monthly_budget ?? null)

  const saveBudget = async (e: FormEvent) => {
    e.preventDefault()
    if (invalid) return
    setSavingBudget(true)
    try {
      await updateMe({ monthly_budget: nextBudget })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      toast.success(nextBudget ? `月度预算已设为 ${money(nextBudget, base)}` : '已取消月度预算')
    } catch (err) {
      toast.error(errText(err, '保存失败'))
    } finally {
      setSavingBudget(false)
    }
  }

  const spend = dash.data?.month_spend
  const pct = user?.monthly_budget && spend != null ? Math.round((spend / user.monthly_budget) * 100) : null

  return (
    <Panel icon={<Wallet />} title="货币与预算" desc="所有金额统计都会折算成基准货币；预算用于仪表盘的超支提醒">
      <div className="grid gap-5 md:grid-cols-2">
        <Field label="基准货币" hint="改了以后，统计和报表会按新货币重新折算" htmlFor="pref-base">
          <NativeSelect id="pref-base" value={base} onChange={(e) => changeBase(e.target.value)} disabled={savingBase || currencies.isLoading}>
            {options.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}{c.name && c.name !== c.code ? ` · ${cnName(c.name)}` : ''}{c.symbol ? `（${c.symbol}）` : ''}
              </option>
            ))}
          </NativeSelect>
        </Field>

        <form onSubmit={saveBudget}>
          <Field
            label="月度预算"
            htmlFor="pref-budget"
            error={invalid ? '请输入不小于 0 的数字' : undefined}
            hint={pct != null ? `当前每月订阅约 ${money(spend, base)}，占预算 ${pct}%` : '留空或填 0 表示不设预算'}
          >
            <div className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[14px] text-faint">{currencySymbol(base).trim()}</span>
                <Input
                  id="pref-budget"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="不设预算"
                  invalid={invalid}
                  className="num pl-9"
                />
              </div>
              <Button type="submit" variant={budgetDirty ? 'primary' : 'secondary'} loading={savingBudget} disabled={!budgetDirty}>保存</Button>
            </div>
          </Field>
        </form>
      </div>
      {pct != null && (
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-surface-3" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(pct, 100)} aria-label="预算使用比例">
          <div className={cn('h-full rounded-full', pct > 100 ? 'bg-late' : pct > 85 ? 'bg-soon' : 'bg-accent')} style={{ width: `${Math.min(pct, 100)}%` }} />
        </div>
      )}
    </Panel>
  )
}

/** 免打扰、每周汇总在「通知」页，日历订阅链接在「日历」页，这里只放入口，避免两处各存一份 */
function RelatedCard() {
  const links = [
    { to: '/notifications', icon: <BellOff className="size-4" />, title: '免打扰时段与每周汇总', desc: '在「通知」页的提醒规则里设置' },
    { to: '/calendar', icon: <CalendarSync className="size-4" />, title: '订阅到手机日历', desc: '在「日历」页点「订阅到手机日历」获取链接' },
  ]
  return (
    <Panel title="其它提醒设置" desc="这些设置放在对应的页面里">
      <div className="grid gap-2 sm:grid-cols-2">
        {links.map((l) => (
          <Link key={l.to} to={l.to} className="flex items-start gap-3 rounded-[var(--radius-card)] border border-line bg-surface-2 p-3 transition-colors hover:border-line-strong">
            <span className="mt-0.5 text-muted">{l.icon}</span>
            <span className="min-w-0">
              <span className="block text-sm text-fg">{l.title}</span>
              <span className="block text-[13px] text-muted">{l.desc}</span>
            </span>
          </Link>
        ))}
      </div>
    </Panel>
  )
}
