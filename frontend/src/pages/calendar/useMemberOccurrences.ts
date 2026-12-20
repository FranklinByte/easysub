// 日历里的「收车费」：页面（pages/Calendar.tsx）只传订阅的续费事项，车友的缴费日由格子和日程列表自己取
import { useMemo } from 'react'
import { useMembers, useSubscriptions } from '@/api/hooks'
import { memberOccurrencesBetween, type Occurrence } from './occurrences'

export function useMemberOccurrences(from: string, to: string, base: string): Occurrence[] {
  const membersQ = useMembers()
  const subsQ = useSubscriptions()
  return useMemo(
    () => (membersQ.data?.length && subsQ.data ? memberOccurrencesBetween(membersQ.data, subsQ.data, from, to, base) : []),
    [membersQ.data, subsQ.data, from, to, base],
  )
}
