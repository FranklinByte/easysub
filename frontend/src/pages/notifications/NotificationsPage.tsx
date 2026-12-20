import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { BellRing, Clock3, RefreshCw, SendHorizontal, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/Button'
import { Card, StatCard } from '@/components/ui/Card'
import { PageHeader, Skeleton, Tip } from '@/components/ui/misc'
import { dateTime } from '@/lib/format'
import { channelState } from './channels'
import { ChannelsCard } from './ChannelsCard'
import { Notice } from './fields'
import { LOG_PAGE, NotifyLogs, parseServerTime } from './NotifyLogs'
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
  const incomplete = cfg.saved ? CHANNEL_KEYS.filter((k) => channelState(k, cfg.saved![k]) === 'incomplete') : []
  const configured = cfg.saved ? CHANNEL_KEYS.filter((k) => ['on', 'ready'].includes(channelState(k, cfg.saved![k]))) : []
  const dirtyCount = cfg.draft ? CHANNEL_KEYS.filter((k) => cfg.isDirty(k)).length : 0

  const recent = useMemo(() => {
    const since = Date.now() - 30 * 86_400_000
    const rows = (logsQ.data || []).filter((l) => parseServerTime(l.sent_at).getTime() >= since)
    return {
      sent: rows.filter((l) => l.status === 'sent').length,
      failed: rows.filter((l) => l.status !== 'sent').length,
      last: (logsQ.data || []).find((l) => l.status === 'sent')?.sent_at,
    }
  }, [logsQ.data])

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
        toast('检查完成，现在没有需要发送的提醒', {
          description: '只会发送今天正好到提醒日的订阅，今天已经发过的不会重复发送。' + (dirtyCount ? ' 未保存的渠道修改不会生效。' : ''),
        })
      }
      qc.invalidateQueries({ queryKey: ['notifications', 'logs'] })
    } catch (e) {
      toast.error((e as Error).message || '检查失败')
    } finally {
      setScanning(false)
    }
  }

  const statLoading = cfg.loading || logsQ.isLoading

  return (
    <div>
      <PageHeader
        title="通知"
        desc="把续费、试用到期等提醒推送到你常用的地方"
        actions={
          <Tip content="马上执行一次续费提醒检查：今天到了提醒日、还没发过的会立刻发出。试用结束等日期提醒只在每日定时检查时发送。">
            <Button variant="primary" icon={<SendHorizontal className="size-4" />} loading={scanning} onClick={runScan}>
              立即检查并发送
            </Button>
          </Tip>
        }
      />

      {/* 概览 */}
      <div className="grid gap-4 sm:grid-cols-3">
        {statLoading ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-[118px] rounded-2xl" />) : (
          <>
            {enabled.length ? (
              <StatCard
                label="已启用渠道"
                value={enabled.length}
                hint={incomplete.length ? `${incomplete.length} 个缺少配置，发不出去` : `共 ${CHANNEL_KEYS.length} 个渠道，已配置 ${configured.length} 个`}
                icon={<BellRing />}
                tone={incomplete.length ? 'soon' : 'ok'}
              />
            ) : (
              <StatCard label="已启用渠道" value={0} hint={cfg.saved ? '还没有启用，提醒不会发出' : '—'} icon={<TriangleAlert />} tone="soon" />
            )}
            <StatCard
              label="近 30 天发送"
              value={recent.sent}
              hint={recent.failed ? `另有 ${recent.failed} 条失败` : recent.last ? `最近一次 ${dateTime(recent.last)}` : '还没有发送过提醒'}
              icon={<SendHorizontal />}
              tone={recent.failed ? 'late' : 'info'}
            />
            <StatCard
              label="每日检查"
              value={infoQ.data?.reminder_scan_time || '—'}
              hint={infoQ.data ? `服务器时区 ${infoQ.data.timezone}` : infoQ.isLoading ? '读取中…' : '读取失败'}
              icon={<Clock3 />}
            />
          </>
        )}
      </div>

      {/* 渠道 */}
      <div className="mt-6">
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
          <Skeleton className="h-[520px] rounded-2xl" />
        )}
      </div>

      {/* 记录 + 规则 */}
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <div className="min-w-0 xl:order-2">
          {user ? <RulesCard key={user.id} user={user} info={infoQ.data} infoLoading={infoQ.isLoading} /> : <Skeleton className="h-96 rounded-2xl" />}
        </div>
        <div className="min-w-0 xl:order-1 xl:col-span-2">
          <NotifyLogs q={logsQ} limit={limit} onMore={() => setLimit((n) => n + LOG_PAGE)} />
        </div>
      </div>
    </div>
  )
}
