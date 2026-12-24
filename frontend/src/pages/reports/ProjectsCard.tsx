// 各项目每月盈亏：每辆车（或一个组合）收多少、付多少、剩多少；没有车友的订阅合成一行
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { api } from '@/api/client'
import type { ProjectCost, ProjectsReport, ProjectTotals } from '@/api/types'
import { SubIcon } from '@/components/SubIcon'
import { Skeleton } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { money } from '@/lib/format'

const COLS = 'sm:grid-cols-[minmax(0,1fr)_110px_110px_120px]'

function names(costs: ProjectCost[]) {
  return costs.length > 6 ? `${costs.slice(0, 5).map((c) => c.name).join('、')} 等 ${costs.length} 项` : costs.map((c) => c.name).join('、')
}

function Net({ net, base, big }: { net: number; base: string; big?: boolean }) {
  return (
    <span className={cn('num text-right font-semibold whitespace-nowrap', big ? 'text-[24px]' : 'text-[19px]', net > 0 ? 'text-ok' : 'text-fg')}>
      {net > 0 ? '+' : net < 0 ? '−' : ''}{money(Math.abs(net), base)}
    </span>
  )
}

/** 一行：手机上收付并到名字下面，电脑上各占一列 */
function Row({ lead, t, base, total }: { lead: ReactNode; t: ProjectTotals; base: string; total?: boolean }) {
  const show = (v: number) => (v > 0 ? money(v, base) : '—')
  return (
    <div className={cn('grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-3', COLS, total && 'border-t-2 border-fg')}>
      <div className="min-w-0">
        {lead}
        <div className="num mt-0.5 text-[14px] text-muted sm:hidden">收 {show(t.income)}，付 {show(t.cost)}</div>
      </div>
      <span className="num hidden text-right text-[17px] text-fg sm:block">{show(t.income)}</span>
      <span className="num hidden text-right text-[17px] text-fg sm:block">{show(t.cost)}</span>
      <Net net={t.net} base={base} big={total} />
    </div>
  )
}

export function ProjectsCard() {
  const q = useQuery({ queryKey: ['reports', 'projects'], queryFn: () => api.get<ProjectsReport>('/api/reports/projects') })
  if (q.isLoading) return <Skeleton className="h-72" />
  if (!q.data || !q.data.projects.length) return null  // 没有车友就没有盈亏可比，上面的「每月付订阅」已经够了
  const { projects, own, total, base_currency: base } = q.data
  return (
    <section>
      <h2 className="text-[22px] font-bold text-fg">各项目盈亏</h2>
      <p className="mt-1 mb-4 text-[15px] text-muted">按每月平均算，假设车友都按时交。编辑订阅时选同一个「组合」，就会合成一个项目</p>
      <div className="border-y border-line">
        <div className={cn('hidden gap-x-4 border-b border-line py-2 text-right text-[14px] text-muted sm:grid', COLS)}>
          <span className="text-left">项目</span><span>每月收</span><span>每月付</span><span>盈亏</span>
        </div>
        <div className="divide-y divide-line">
          {projects.map((p) => (
            <Row key={p.key} t={p} base={base} lead={(
              <Link to={`/carpool?sub=${p.sub_id}`} className="group flex min-w-0 items-center gap-3">
                <SubIcon icon={p.icon} name={p.name} size={34} />
                <span className="min-w-0">
                  <span className="block truncate text-[16px] font-medium text-fg group-hover:underline">{p.name}</span>
                  <span className="block text-[14px] text-muted">
                    {p.members} 人在车{(p.costs.length > 1 || (p.costs[0] && p.costs[0].name !== p.name)) && `，付 ${names(p.costs)}`}
                  </span>
                </span>
              </Link>
            )} />
          ))}
          {own.costs.length > 0 && (
            <Row t={own} base={base} lead={(
              <>
                <div className="text-[16px] font-medium text-fg">没有车友的订阅</div>
                <div className="text-[14px] text-pretty text-muted">{names(own.costs)}</div>
              </>
            )} />
          )}
        </div>
        <Row t={total} base={base} total lead={<div className="text-[16px] font-bold text-fg">合计</div>} />
      </div>
    </section>
  )
}
