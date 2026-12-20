import { useQuery } from '@tanstack/react-query'
import { CalendarRange, Download, Layers, Package, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { api, download } from '@/api/client'
import { useCategories, useSubscriptions } from '@/api/hooks'
import type { Insights, Subscription } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { RenewDialog } from '@/components/RenewDialog'
import { Button } from '@/components/ui/Button'
import { StatCard } from '@/components/ui/Card'
import { PageHeader, Skeleton } from '@/components/ui/misc'
import { todayYMD } from '@/lib/billing'
import { money } from '@/lib/format'
import { CategoryCard } from './reports/CategoryCard'
import { ForecastCard } from './reports/ForecastCard'
import { ExpiredCard, OneTimeCard, RankingCard, RecentPaymentsCard, UpcomingCard, type CatLookup } from './reports/ListCards'
import type { CategoryDetail, RecentPayments } from './reports/types'

const round2 = (v: number) => Math.round(v * 100) / 100

export default function ReportsPage() {
  const { user } = useAuth()
  const insights = useQuery({ queryKey: ['reports', 'insights'], queryFn: () => api.get<Insights>('/api/reports/insights') })
  const detail = useQuery({ queryKey: ['reports', 'category-detail'], queryFn: () => api.get<CategoryDetail>('/api/reports/category-detail') })
  const ranking = useQuery({ queryKey: ['reports', 'ranking'], queryFn: () => api.get<Subscription[]>('/api/reports/ranking') })
  const oneTime = useQuery({ queryKey: ['reports', 'one-time'], queryFn: () => api.get<Subscription[]>('/api/reports/one-time') })
  const expired = useQuery({ queryKey: ['reports', 'expired'], queryFn: () => api.get<Subscription[]>('/api/reports/expired') })
  const payments = useQuery({ queryKey: ['reports', 'recent-payments'], queryFn: () => api.get<RecentPayments>('/api/reports/recent-payments') })
  const subsQ = useSubscriptions()
  const cats = useCategories()
  const [renewing, setRenewing] = useState<Subscription | null>(null)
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
        title="报表分析"
        desc={`所有金额按基准货币 ${base} 折算，汇率取当前汇率表`}
        actions={<Button icon={<Download className="size-4" />} loading={exporting} onClick={exportCsv}>导出 CSV</Button>}
      />

      {/* 统计卡片 */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statsLoading ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[118px] rounded-2xl" />) : (
          <>
            <StatCard label="每月合计" value={money(monthly, base)} hint="启用中的周期订阅，折算成月" icon={<Wallet />} />
            <StatCard
              label="每年预估"
              value={money(round2(monthly * 12), base)}
              hint={monthly > 0 ? `平均每天约 ${money(round2((monthly * 12) / 365), base)}` : '每月合计 × 12'}
              icon={<CalendarRange />}
            />
            <StatCard
              label="周期订阅"
              value={recurringCount}
              hint={[
                recurringCount > 0 ? `平均每个 ${money(round2(monthly / recurringCount), base)}/月` : '还没有启用的周期订阅',
                paused ? `${paused} 个已停用` : '',
              ].filter(Boolean).join(' · ')}
              icon={<Layers />}
              tone="info"
            />
            <StatCard
              label="永久购买"
              value={money(detail.data?.one_time_total, base)}
              hint={oneTimeCount ? `${oneTimeCount} 项买断，一次性付清` : '还没有买断项目'}
              icon={<Package />}
            />
          </>
        )}
      </div>

      {/* 趋势 + 分类 */}
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <ForecastCard subs={subsQ.data} base={base} today={today} loading={subsQ.isLoading} />
        </div>
        <CategoryCard
          insights={insights.data}
          detail={detail.data}
          ranking={ranking.data}
          cats={cats.data || []}
          loading={insights.isLoading}
        />
      </div>

      {/* 排行 + 续费情况 */}
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <RankingCard ranking={ranking.data} monthlyTotal={monthly} base={base} cat={cat} loading={ranking.isLoading} />
        <div className="flex min-w-0 flex-col gap-6">
          <UpcomingCard base={base} cat={cat} onRenew={setRenewing} />
          <ExpiredCard items={expired.data} base={base} cat={cat} loading={expired.isLoading} onRenew={setRenewing} />
        </div>
      </div>

      {/* 付款记录 */}
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <RecentPaymentsCard data={payments.data} loading={payments.isLoading} />
        <OneTimeCard items={oneTime.data} byCategory={detail.data?.one_time} base={base} cat={cat} loading={oneTime.isLoading} />
      </div>

      <RenewDialog key={renewing?.id} sub={renewing} onClose={() => setRenewing(null)} />
    </div>
  )
}
