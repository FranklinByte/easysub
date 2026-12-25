// 车队相关的查询键和刷新
import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { qk } from '@/api/hooks'

export const paymentsKey = (memberId: number) => ['member-payments', memberId] as const

/** 车友有增删改或收款后刷新；新建/删除/上下车会改变订阅上的 member_count，要连订阅列表一起刷新 */
export function useInvalidateMembers() {
  const qc = useQueryClient()
  return useCallback((withSubs = false) => {
    qc.invalidateQueries({ queryKey: qk.members })
    qc.invalidateQueries({ queryKey: ['member-payments'] })
    // 车费和收款会改变每月收支
    qc.invalidateQueries({ queryKey: qk.dashboard })
    qc.invalidateQueries({ queryKey: ['reports'] })
    if (withSubs) qc.invalidateQueries({ queryKey: qk.subscriptions })
  }, [qc])
}
