import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw, SendHorizontal } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PageHeader, Skeleton, Tip } from '@/components/ui/misc'
import { ChannelsCard } from './ChannelsCard'
import { Notice } from './fields'
import { LOG_PAGE, NotifyLogs } from './NotifyLogs'
import { RulesCard } from './RulesCard'
import { CHANNEL_KEYS, type NotifyLog, type SystemInfo } from './types'
import { useNotifyConfig } from './useNotifyConfig'

interface ScanResult { sent?: number; failed?: number; skipped?: string }

export default function NotificationsPage() {
  const qc = useQueryClient()
  const { user } = useAuth()
  const cfg = useNotifyConfig()
  const [limit, setLimit] = useState(LOG_PAGE)
  const logsQ = useQuery({
    queryKey: ['notifications', 'logs', limit],
    queryFn: () => api.get<NotifyLog[]>('/api/notifications/logs', { limit }),
    placeholderData: keepPreviousData,
  })
  const infoQ = useQuery({
    queryKey: ['system', 'info'],
    queryFn: () => api.get<SystemInfo>('/api/system/info'),
    staleTime: 5 * 60_000,
  })
  const [scanning, setScanning] = useState(false)

  const enabled = cfg.saved ? CHANNEL_KEYS.filter((k) => cfg.saved![k].enabled) : []
  const dirtyCount = cfg.draft ? CHANNEL_KEYS.filter((k) => cfg.isDirty(k)).length : 0

  const runScan = async () => {
    if (cfg.saved && enabled.length === 0) {
      toast.error('还没有启用任何通知渠道', { description: '先在下方配置一个渠道并打开开关、保存后再试。' })
      return
    }
    setScanning(true)
    try {
      const r = await api.post<ScanResult>('/api/notifications/run-scan')
      const sent = r.sent ?? 0
      const failed = r.failed ?? 0
      if (r.skipped) toast.error(`没有执行：${r.skipped}`)
      else if (sent > 0) toast.success(`已发送 ${sent} 条提醒${failed ? `，${failed} 条失败` : ''}`, { description: '发送结果见下方通知记录。' })
      else if (failed > 0) toast.error(`${failed} 条提醒发送失败`, { description: '失败的渠道会在当天自动重试，详情见通知记录。' })
      else {
        toast('今天没有要发的了', {
          description: '没有到提醒日的事，或者已经发过了。' + (dirtyCount ? ' 未保存的渠道修改不会生效。' : ''),
        })
      }
      qc.invalidateQueries({ queryKey: ['notifications', 'logs'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
    } catch (e) {
      toast.error((e as Error).message || '检查失败')
    } finally {
      setScanning(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="通知"
        desc="每天一条消息，告诉你今天要付谁、收谁、保哪张卡"
        actions={
          <Tip content="把今天该提醒、还没发过的合成一条，现在就发。发过的不会重复。">
            <Button variant="primary" icon={<SendHorizontal className="size-4" />} loading={scanning} onClick={runScan}>
              立即检查并发送
            </Button>
          </Tip>
        }
      />

      {enabled.length > 0 && <Preview time={infoQ.data?.reminder_scan_time} on />}

      {/* 渠道 */}
      <div className={enabled.length > 0 ? 'mt-10' : undefined}>
        {cfg.draft && cfg.saved ? (
          <ChannelsCard cfg={{ ...cfg, draft: cfg.draft, saved: cfg.saved }} />
        ) : cfg.error ? (
          <Card className="p-5">
            <Notice
              tone="late"
              title="通知配置加载失败"
              action={<Button size="sm" icon={<RefreshCw className="size-3.5" />} onClick={() => cfg.refetch()}>重试</Button>}
            >
              {cfg.error.message}。加载成功之前不能修改，以免覆盖已有配置。
            </Notice>
          </Card>
        ) : (
          <Skeleton className="h-[520px] rounded-[var(--radius-card)]" />
        )}
      </div>

      {enabled.length === 0 && <div className="mt-10"><Preview time={infoQ.data?.reminder_scan_time} /></div>}

      {/* 记录 + 规则 */}
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <div className="min-w-0 xl:order-2">
          {user ? <RulesCard key={user.id} user={user} info={infoQ.data} infoLoading={infoQ.isLoading} /> : <Skeleton className="h-96 rounded-[var(--radius-card)]" />}
        </div>
        <div className="min-w-0 xl:order-1 xl:col-span-2">
          <NotifyLogs q={logsQ} limit={limit} onMore={() => setLimit((n) => n + LOG_PAGE)} />
        </div>
      </div>
    </div>
  )
}

/** 今天这条提醒会长什么样 */
function Preview({ time, on }: { time?: string; on?: boolean }) {
  const q = useQuery({ queryKey: ['notify-preview'], queryFn: () => api.get<{ items: number; subject: string; text: string }>('/api/notifications/preview') })
  if (!q.data) return null
  return (
    <section className="max-w-[640px]">
      <h2 className="text-[22px] font-bold text-fg">今天的提醒</h2>
      <p className="mt-1 text-[15px] text-muted">{!q.data.items ? '今天没有要提醒的事，不会发消息。' : on ? `每天 ${time || '09:00'} 发出，今天的内容：` : `接通以后，每天 ${time || '09:00'} 会收到这样一条：`}</p>
      {q.data.items > 0 && <pre className="mt-3 rounded-[var(--radius-card)] rounded-tl-none bg-surface-2 px-4 py-3.5 font-sans text-[15px] leading-relaxed break-words whitespace-pre-wrap text-fg">{q.data.text}</pre>}
    </section>
  )
}
