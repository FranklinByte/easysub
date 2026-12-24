// 「外币按 12月24日 的汇率折算」：有外币订阅时，在有折算金额的页面标明用的是哪天的汇率（手机上也看得到，不靠悬停）
import { useRates, useSubscriptions } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { localDay, shortDate } from '@/lib/format'

export function RateNote({ className }: { className?: string }) {
  const { user } = useAuth()
  const base = user?.base_currency || 'CNY'
  const foreign = useSubscriptions().data?.some((s) => s.is_active && s.amount > 0 && s.currency !== base) ?? false
  const day = localDay(useRates(foreign).data?.updated_at)
  if (!foreign || !day) return null
  return <span className={className}>外币按 {shortDate(day)} 的汇率折算</span>
}
