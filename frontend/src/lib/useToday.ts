import { useEffect, useState } from 'react'
import { todayYMD } from './billing'

/** 返回当前本地日期 YYYY-MM-DD；页面开着跨过零点或从后台切回时自动刷新 */
export function useToday(): string {
  const [today, setToday] = useState(todayYMD)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const sync = () => {
      const now = todayYMD()
      setToday((prev) => (prev === now ? prev : now))
    }
    const arm = () => {
      const d = new Date()
      const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 2)
      const ms = Math.max(1000, nextMidnight.getTime() - d.getTime())
      timer = setTimeout(() => { sync(); arm() }, ms)
    }
    const onVisible = () => { if (document.visibilityState === 'visible') sync() }
    arm()
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [])
  return today
}
