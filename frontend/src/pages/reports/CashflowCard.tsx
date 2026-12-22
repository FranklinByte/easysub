// 实际收支：最近几个月真的付出去多少、收回来多少（按付款记录和收款记录，不是推算）
import { useQuery } from '@tanstack/react-query'
import { api } from '@/api/client'
import type { Cashflow } from '@/api/types'
import { Skeleton } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { money } from '@/lib/format'

export function useCashflow() {
  return useQuery({ queryKey: ['reports', 'cashflow'], queryFn: () => api.get<Cashflow>('/api/reports/cashflow', { months: 6 }) })
}

export function CashflowCard() {
  const q = useCashflow()
  if (q.isLoading) return <Skeleton className="h-64" />
  if (!q.data) return null
  const { months, base_currency: base } = q.data
  const max = Math.max(1, ...months.flatMap((m) => [m.paid, m.received]))
  const empty = months.every((m) => !m.paid && !m.received)
  return (
    <section>
      <h2 className="text-[22px] font-bold text-fg">实际收付</h2>
      <p className="mt-1 mb-4 text-[15px] text-muted">按你点过的「已付」「已收到」「已保号」和自动扣款记录汇总</p>
      {empty ? <p className="border-y border-line py-6 text-[15px] text-muted">还没有记录。付款或收款后点一下，这里就会开始累计。</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[320px] border-collapse text-[15px]">
            <thead><tr className="border-b border-line text-left text-[14px] text-muted">
              <th className="w-14 py-2 font-normal">月份</th>
              <th className="py-2 font-normal"><span className="mr-4 inline-flex items-center gap-1.5"><i className="size-2.5 bg-ok" />收</span><span className="inline-flex items-center gap-1.5"><i className="size-2.5 bg-fg" />付</span></th>
              <th className="w-28 py-2 text-right font-normal">差额</th>
            </tr></thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month} className="border-b border-line">
                  <th className="num py-2.5 text-left text-[17px] text-fg">{Number(m.month.slice(5))}月</th>
                  <td className="py-2.5 pr-4">
                    {([['bg-ok', m.received, '收'], ['bg-fg', m.paid, '付']] as const).map(([c, v, k]) => (
                      <div key={k} className="flex h-[18px] items-center gap-2" title={`${k} ${money(v, base)}`}>
                        <span className={cn('h-2.5', c)} style={{ width: `${(v / max) * 78}%`, minWidth: v ? 2 : 0 }} />
                        <span className="num text-[14px] text-muted">{v ? money(v, base) : ''}</span>
                      </div>
                    ))}
                  </td>
                  <td className={cn('num py-2.5 text-right text-[17px] font-semibold', m.net > 0 ? 'text-ok' : 'text-fg')}>{m.net > 0 ? '+' : m.net < 0 ? '−' : ''}{money(Math.abs(m.net), base)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
