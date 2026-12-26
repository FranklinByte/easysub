// 保号页的小部件：保号方式图标、状态标签、有效期进度条、刷新
import { useQueryClient } from '@tanstack/react-query'
import { Coins, Ellipsis, Infinity as InfinityIcon, MessageSquareText, PhoneCall, Receipt, Wifi } from 'lucide-react'
import { useCallback, type ReactNode } from 'react'
import { qk, useInvalidateSubscriptionData } from '@/api/hooks'
import type { KeepAction } from '@/api/types'
import { Badge } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { SIM_STATUS_LABEL, type SimStatus } from './model'

export const keepLogsKey = (subId: number) => ['keep-logs', subId] as const

/** 保号 / 撤销 / 编辑后：刷新订阅相关的所有数据和保号记录 */
export function useInvalidateSims() {
  const qc = useQueryClient()
  const invalidateSubs = useInvalidateSubscriptionData()
  return useCallback(() => {
    invalidateSubs()
    qc.invalidateQueries({ queryKey: ['keep-logs'] })
  }, [qc, invalidateSubs])
}

/** 改了保号规则后刷新 */
export function useInvalidateRules() {
  const qc = useQueryClient()
  return useCallback(() => { qc.invalidateQueries({ queryKey: qk.keepRules }) }, [qc])
}

const ACTION_ICON: Record<KeepAction, ReactNode> = {
  sms: <MessageSquareText />, topup: <Coins />, call: <PhoneCall />, data: <Wifi />, spend: <Receipt />, other: <Ellipsis />, none: <InfinityIcon />,
}

export function ActionIcon({ action, className }: { action: KeepAction | null | undefined; className?: string }) {
  return <span className={cn('inline-flex [&>svg]:size-full', className)} aria-hidden>{ACTION_ICON[action || 'other']}</span>
}

const STATUS_TONE: Record<SimStatus, 'late' | 'soon' | 'ok' | 'muted'> = {
  lost: 'late', late: 'late', soon: 'soon', ok: 'ok', forever: 'ok', paused: 'muted', none: 'muted',
}

export function SimBadge({ status }: { status: SimStatus }) {
  return <Badge tone={STATUS_TONE[status]} dot>{SIM_STATUS_LABEL[status]}</Badge>
}

export const SIM_TEXT_TONE: Record<SimStatus, string> = {
  lost: 'text-late', late: 'text-late', soon: 'text-soon', ok: 'text-soft', forever: 'text-soft', paused: 'text-faint', none: 'text-faint',
}

const BAR_TONE: Record<SimStatus, string> = {
  lost: 'bg-late', late: 'bg-late', soon: 'bg-now', ok: 'bg-accent', forever: 'bg-ok', paused: 'bg-line-strong', none: 'bg-line-strong',
}

/** 有效期还剩多少（单值进度条，旁边总有「还剩 N 天」文字，不只靠颜色） */
export function ValidityBar({ left, status, label }: { left: number | null; status: SimStatus; label: string }) {
  const pct = left == null ? 0 : Math.round(left * 100)
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3"
    >
      <div className={cn('h-full rounded-full transition-[width] duration-500', BAR_TONE[status])} style={{ width: `${Math.max(pct, left != null && left > 0 ? 3 : 0)}%` }} />
    </div>
  )
}
