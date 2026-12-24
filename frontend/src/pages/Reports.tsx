import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { api, download } from '@/api/client'
import { useCategories, useSubscriptions } from '@/api/hooks'
import type { Insights, Subscription } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { RateNote } from '@/components/RateNote'
import { Button } from '@/components/ui/Button'
import { StatCard } from '@/components/ui/Card'
import { PageHeader, Skeleton } from '@/components/ui/misc'
import { todayYMD } from '@/lib/billing'
import { money } from '@/lib/format'
import { CashflowCard, useCashflow } from './reports/CashflowCard'
import { CategoryCard } from './reports/CategoryCard'
import { ForecastCard } from './reports/ForecastCard'
import { ProjectsCard } from './reports/ProjectsCard'
import { OneTimeCard, RankingCard, RecentPaymentsCard, type CatLookup } from './reports/ListCards'
import type { CategoryDetail, RecentPayments } from './reports/types'

const round2 = (v: number) => Math.round(v * 100) / 100

export default function ReportsPage() {
  const { user } = useAuth()
  const insights = useQuery({ queryKey: ['reports', 'insights'], queryFn: () => api.get<Insights>('/api/reports/insights') })
  const detail = useQuery({ queryKey: ['reports', 'category-detail'], queryFn: () => api.get<CategoryDetail>('/api/reports/category-detail') })
  const ranking = useQuery({ queryKey: ['reports', 'ranking'], queryFn: () => api.get<Subscription[]>('/api/reports/ranking') })
  const oneTime = useQuery({ queryKey: ['reports', 'one-time'], queryFn: () => api.get<Subscription[]>('/api/reports/one-time') })
  const payments = useQuery({ queryKey: ['reports', 'recent-payments'], queryFn: () => api.get<RecentPayments>('/api/reports/recent-payments') })
  const subsQ = useSubscriptions()
  const cats = useCategories()
  const flow = useCashflow()
  const [exporting, setExporting] = useState(false)

  const base = insights.data?.base_currency || detail.data?.base_currency || user?.base_currency || 'CNY'
  const today = todayYMD()
  const catMap = useMemo(() => new Map((cats.data || []).map((c) => [c.id, c])), [cats.data])
  const cat: CatLookup = (id) => (id != null ? catMap.get(id) : undefined)

  const monthly = insights.data?.monthly_total ?? 0
  const recurringCount = (detail.data?.recurring || []).reduce((n, r) => n + r.count, 0)
  const oneTimeCount = (detail.data?.one_time || []).reduce((n, r) => n + r.count, 0)
  const paused = (subsQ.data || []).filter((s) => s.billing_type === 'recurring' && !s.is_active).length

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

  const statsLoading = insights.isLoading || detail.isLoading

  return (
    <div>
      <PageHeader
        title="账目"
        desc={<>付出去和收回来的都在这里，按 {base} 折算<RateNote className="block" /></>}
        actions={<Button icon={<Download className="size-4" />} loading={exporting} onClick={exportCsv}>导出 CSV</Button>}
      />

      {/* 关键数字 */}
      <div className="grid grid-cols-2 gap-x-8 gap-y-7 lg:grid-cols-4">
        {statsLoading || flow.isLoading ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />) : (
          <>
            <StatCard label="每月付订阅" value={money(monthly, base)} hint={`${recurringCount} 项周期订阅${paused ? `，另有 ${paused} 项停用` : ''}`} />
            <StatCard label="每月收车费" value={money(flow.data?.monthly_income ?? 0, base)} hint="在车车友，不含空位" />
            <StatCard label={(flow.data?.monthly_net ?? 0) >= 0 ? '每月剩下' : '每月自己出'} value={money(Math.abs(flow.data?.monthly_net ?? 0), base)} hint={`一年约 ${money(round2(Math.abs(flow.data?.monthly_net ?? 0) * 12), base)}`} />
            <StatCard label="买断" value={money(detail.data?.one_time_total, base)} hint={oneTimeCount ? `${oneTimeCount} 项，不算进每月` : '没有买断的东西'} />
          </>
        )}
      </div>

      <div className="mt-12"><ProjectsCard /></div>

      <div className="mt-12"><CashflowCard /></div>

      <div className="mt-12"><ForecastCard subs={subsQ.data} base={base} today={today} loading={subsQ.isLoading} /></div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <CategoryCard insights={insights.data} detail={detail.data} ranking={ranking.data} cats={cats.data || []} loading={insights.isLoading} />
        <RankingCard ranking={ranking.data} monthlyTotal={monthly} base={base} cat={cat} loading={ranking.isLoading} />
      </div>

      {/* 付款记录 */}
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <RecentPaymentsCard data={payments.data} loading={payments.isLoading} />
        <OneTimeCard items={oneTime.data} byCategory={detail.data?.one_time} base={base} cat={cat} loading={oneTime.isLoading} />
      </div>
    </div>
  )
}
