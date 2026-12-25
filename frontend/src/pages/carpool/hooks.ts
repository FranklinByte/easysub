// 车队相关的查询键和刷新
import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { toast } from 'sonner'
import { qk } from '@/api/hooks'
import type { ShareMember, Subscription } from '@/api/types'
import { copyText } from '@/lib/clipboard'
import { dunText } from './model'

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

/** 把催款话术复制到剪贴板，去微信、QQ 里粘贴发给车友 */
export async function copyDun(m: ShareMember, sub: Subscription) {
  const text = dunText(m, sub)
  if (await copyText(text)) toast.success(`已复制，粘贴发给 ${m.name}`, { description: text })
  else toast.error('复制失败，请手动复制这段话', { description: text, duration: 15000 })
}
