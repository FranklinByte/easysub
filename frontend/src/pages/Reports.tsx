import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { api, download } from '@/api/client'
import { useCategories, useSubscriptions } from '@/api/hooks'
import type { Insights, Subscription } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { RateNote } from '@/components/RateNote'
import { Button } from '@/components/ui/Button'
import { StatCard } from '@/components/ui/Card'
import { PageHeader, Skeleton, Tabs } from '@/components/ui/misc'
import { money, round2 } from '@/lib/format'
import { useToday } from '@/lib/useToday'
import { CashflowCard, useCashflow } from './reports/CashflowCard'
import { CategoryCard } from './reports/CategoryCard'
import { ForecastCard } from './reports/ForecastCard'
import { ProjectsCard } from './reports/ProjectsCard'
import { OneTimeCard, RankingCard, RecentPaymentsCard, type CatLookup } from './reports/ListCards'
import type { CategoryDetail, RecentPayments } from './reports/types'

type ReportTab = 'overview' | 'forecast' | 'breakdown'

const REPORT_TABS: { value: ReportTab; label: string }[] = [
  { value: 'overview', label: '盈亏与收付' },
  { value: 'forecast', label: '未来 12 个月' },
  { value: 'breakdown', label: '分类与明细' },
]

export default function ReportsPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const rawTab = params.get('tab') as ReportTab | null
  const tab: ReportTab = REPORT_TABS.some((t) => t.value === rawTab) ? rawTab! : 'overview'
  const setTab = (v: string) => {
    setParams((p) => {
      const next = new URLSearchParams(p)
      if (v === 'overview') next.delete('tab')
      else next.set('tab', v)
      return next
    }, { replace: true })
  }

  const onBreakdown = tab === 'breakdown'
  const subsQ = useSubscriptions()
  const flow = useCashflow()
  const cats = useCategories()
  const insights = useQuery({ queryKey: ['reports', 'insights'], queryFn: () => api.get<Insights>('/api/reports/insights'), enabled: onBreakdown })
  const detail = useQuery({ queryKey: ['reports', 'category-detail'], queryFn: () => api.get<CategoryDetail>('/api/reports/category-detail'), enabled: onBreakdown })
  const ranking = useQuery({ queryKey: ['reports', 'ranking'], queryFn: () => api.get<Subscription[]>('/api/reports/ranking'), enabled: onBreakdown })
  const oneTime = useQuery({ queryKey: ['reports', 'one-time'], queryFn: () => api.get<Subscription[]>('/api/reports/one-time'), enabled: onBreakdown })
  const payments = useQuery({ queryKey: ['reports', 'recent-payments'], queryFn: () => api.get<RecentPayments>('/api/reports/recent-payments'), enabled: onBreakdown })
  const [exporting, setExporting] = useState(false)

  const base = flow.data?.base_currency || insights.data?.base_currency || user?.base_currency || 'CNY'
  const today = useToday()
  const catMap = useMemo(() => new Map((cats.data || []).map((c) => [c.id, c])), [cats.data])
  const cat: CatLookup = (id) => (id != null ? catMap.get(id) : undefined)

  const subs = useMemo(() => subsQ.data || [], [subsQ.data])
  const monthly = flow.data?.monthly_cost ?? insights.data?.monthly_total ?? 0
  const recurringCount = useMemo(() => subs.filter((s) => s.billing_type === 'recurring' && s.is_active).length, [subs])
  const paused = useMemo(() => subs.filter((s) => s.billing_type === 'recurring' && !s.is_active).length, [subs])
  const oneTimeSubs = useMemo(() => subs.filter((s) => s.billing_type === 'one_time' && s.is_active), [subs])
  const oneTimeTotal = useMemo(() => round2(oneTimeSubs.reduce((n, s) => n + (s.amount_in_base ?? (s.currency === base ? s.amount : 0)), 0)), [oneTimeSubs, base])

  async function exportCsv() {
    setExporting(true)
    try {
      await download('/api/reports/export.csv', 'report.csv')
      toast.success('报表已导出')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setExporting(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="账目"
        desc={<>付出去和收回来的都在这里，按 {base} 折算<RateNote className="block" /></>}
        actions={<Button icon={<Download className="size-4" />} loading={exporting} onClick={exportCsv}>导出 CSV</Button>}
      />

      {/* 关键数字 */}
      <div className="grid grid-cols-2 gap-x-8 gap-y-7 lg:grid-cols-4">
        {flow.isLoading || subsQ.isLoading ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />) : (
          <>
            <StatCard label="每月付订阅" value={money(monthly, base)} hint={`${recurringCount} 项周期订阅${paused ? `，另有 ${paused} 项停用` : ''}`} />
            <StatCard label="每月收车费" value={money(flow.data?.monthly_income ?? 0, base)} hint="在车车友，不含空位" />
            <StatCard label={(flow.data?.monthly_net ?? 0) >= 0 ? '每月剩下' : '每月自己出'} value={money(Math.abs(flow.data?.monthly_net ?? 0), base)} hint={`一年约 ${money(round2(Math.abs(flow.data?.monthly_net ?? 0) * 12), base)}`} />
            <StatCard label="买断" value={money(oneTimeTotal, base)} hint={oneTimeSubs.length ? `${oneTimeSubs.length} 项，不算进每月` : '没有买断的东西'} />
          </>
        )}
      </div>

      {/* 分栏：为后续「账户与流水」留出结构 */}
      <div className="mt-10 border-b border-line">
        <Tabs value={tab} onChange={setTab} items={REPORT_TABS} />
      </div>

      {tab === 'overview' && (
        <div className="mt-8 space-y-12">
          <ProjectsCard />
          <CashflowCard />
        </div>
      )}

      {tab === 'forecast' && (
        <div className="mt-8">
          <ForecastCard subs={subsQ.data} base={base} today={today} loading={subsQ.isLoading} />
        </div>
      )}

      {tab === 'breakdown' && (
        <div className="mt-8 space-y-12">
          <div className="grid items-start gap-10 lg:grid-cols-2">
            <CategoryCard insights={insights.data} detail={detail.data} ranking={ranking.data} cats={cats.data || []} loading={insights.isLoading} />
            <RankingCard ranking={ranking.data} monthlyTotal={monthly} base={base} cat={cat} loading={ranking.isLoading} />
          </div>
          <div className="grid items-start gap-10 lg:grid-cols-2">
            <RecentPaymentsCard data={payments.data} loading={payments.isLoading} />
            <OneTimeCard items={oneTime.data} byCategory={detail.data?.one_time} base={base} cat={cat} loading={oneTime.isLoading} />
          </div>
        </div>
      )}
    </div>
  )
}
