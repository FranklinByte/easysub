// 通知记录：GET /api/notifications/logs。按日期分组，成功/失败筛选，长消息可展开。
import type { UseQueryResult } from '@tanstack/react-query'
import { BellOff, ChevronDown, Inbox, RefreshCw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useMembers, useSubscriptions } from '@/api/hooks'
import type { ShareMember, Subscription } from '@/api/types'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge, EmptyState, Skeleton, Tabs, Tip } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { dateTime } from '@/lib/format'
import { CHANNELS } from './channels'
import { Notice } from './fields'
import type { ChannelKey, NotifyLog } from './types'

export const LOG_PAGE = 50
const LOG_MAX = 500

/** 后端时间不带时区（UTC），转成本地 Date */
export function parseServerTime(iso: string) {
  return new Date(iso.endsWith('Z') || /[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`)
}

/** 车费催缴的记录：days_before = -(1000 + 车友 id)，返回车友 id；其它记录返回 null */
export function memberIdOfLog(d: number): number | null {
  return d <= -1000 ? -d - 1000 : null
}

/** days_before 的含义：>=0 提前天数；-1 试用结束；-2 取消截止；-3 付款卡到期；<= -1000 车费催缴（车队） */
function eventLabel(d: number): { text: string; tone: 'info' | 'soon' | 'late' | 'accent' | 'default' } {
  if (memberIdOfLog(d) !== null) return { text: '车费催缴', tone: 'accent' }
  if (d === -1) return { text: '试用结束', tone: 'soon' }
  if (d === -2) return { text: '取消截止', tone: 'soon' }
  if (d === -3) return { text: '付款卡到期', tone: 'soon' }
  if (d === 0) return { text: '当天到期', tone: 'late' }
  if (d > 0) return { text: `提前 ${d} 天`, tone: 'info' }
  return { text: '提醒', tone: 'default' }
}

/** 去掉 Telegram Markdown 的加粗符号和转义，便于阅读 */
function cleanMessage(s: string) {
  return s.replace(/\\\*/g, '\uE000').replace(/\*/g, '').replace(/\uE000/g, '*').replace(/\\([_`[])/g, '$1').trim()
}

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

function dayTitle(d: Date) {
  const today = new Date()
  const y = new Date(today); y.setDate(today.getDate() - 1)
  const md = `${d.getMonth() + 1}月${d.getDate()}日`
  const wk = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
  if (dayKey(d) === dayKey(today)) return `今天 · ${md}`
  if (dayKey(d) === dayKey(y)) return `昨天 · ${md}`
  return d.getFullYear() === today.getFullYear() ? `${md} ${wk}` : `${d.getFullYear()}年${md}`
}

type Filter = 'all' | 'sent' | 'failed'

/** 后端按事件记录，一条合并提醒会有好几行内容相同的记录：合成一行，记下包含几件事 */
export function mergeLogs(rows: NotifyLog[]): NotifyLog[] {
  const out: NotifyLog[] = []
  for (const r of rows) {
    const last = out[out.length - 1]
    const same = last && r.event_key && last.event_key && last.channel === r.channel && last.status === r.status && last.message === r.message
      && Math.abs(parseServerTime(last.sent_at).getTime() - parseServerTime(r.sent_at).getTime()) < 5000
    if (same) last.count = (last.count ?? 1) + 1
    else out.push({ ...r, count: 1 })
  }
  return out
}

export function NotifyLogs({ q, limit, onMore }: {
  q: UseQueryResult<NotifyLog[]>
  limit: number
  onMore: () => void
}) {
  const subs = useSubscriptions()
  const subMap = useMemo(() => new Map((subs.data || []).map((s) => [s.id, s])), [subs.data])
  const members = useMembers()
  const memberMap = useMemo(() => new Map((members.data || []).map((m) => [m.id, m])), [members.data])
  const [filter, setFilter] = useState<Filter>('all')
  const logs = useMemo(() => mergeLogs(q.data || []), [q.data])
  const counts = {
    all: logs.length,
    sent: logs.filter((l) => l.status === 'sent').length,
    failed: logs.filter((l) => l.status !== 'sent').length,
  }
  const shown = useMemo(
    () => (filter === 'all' ? logs : logs.filter((l) => (filter === 'sent' ? l.status === 'sent' : l.status !== 'sent'))),
    [logs, filter],
  )

  const groups = useMemo(() => {
    const m = new Map<string, { date: Date; items: NotifyLog[] }>()
    for (const l of shown) {
      const d = parseServerTime(l.sent_at)
      const k = Number.isNaN(d.getTime()) ? 'unknown' : dayKey(d)
      if (!m.has(k)) m.set(k, { date: d, items: [] })
      m.get(k)!.items.push(l)
    }
    return [...m.values()]
  }, [shown])

  return (
    <Card>
      <CardHeader
        title="通知记录"
        desc={q.data ? (logs.length ? `最近 ${logs.length} 条发送结果` : '每次发送的结果都会记在这里') : undefined}
        action={
          <Tip content="刷新">
            <Button variant="ghost" size="icon-sm" aria-label="刷新通知记录" onClick={() => q.refetch()} disabled={q.isFetching}>
              <RefreshCw className={cn('size-4', q.isFetching && 'animate-spin')} />
            </Button>
          </Tip>
        }
      />

      {q.isLoading ? (
        <div className="space-y-3 px-5 pb-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : q.isError ? (
        <div className="px-5 pb-5">
          <Notice tone="late" title="通知记录加载失败" action={<Button size="sm" onClick={() => q.refetch()}>重试</Button>}>
            {(q.error as Error)?.message}
          </Notice>
        </div>
      ) : logs.length === 0 ? (
        <EmptyState
          icon={<Inbox />}
          title="还没有通知记录"
          desc="订阅到了提醒日，每个渠道的发送结果都会记在这里。也可以点右上角「立即检查并发送」试试。"
          className="pb-14"
        />
      ) : (
        <>
          <div className="px-5 pb-1">
            <Tabs
              value={filter}
              onChange={(v) => setFilter(v as Filter)}
              items={[
                { value: 'all', label: '全部', count: counts.all },
                { value: 'sent', label: '成功', count: counts.sent },
                { value: 'failed', label: '失败', count: counts.failed },
              ]}
            />
          </div>
          <div className="px-2 pb-3">
            {groups.length === 0 && (
              <EmptyState icon={<BellOff />} title={filter === 'failed' ? '没有失败的记录' : '没有成功的记录'} className="py-10" />
            )}
            {groups.map((g) => (
              <div key={dayKey(g.date)} className="mt-2">
                <div className="flex items-center gap-2 px-3 py-1.5 text-[13px]">
                  <span className="size-1.5 rounded-full bg-line-strong" />
                  <span className="font-medium text-soft">{Number.isNaN(g.date.getTime()) ? '未知日期' : dayTitle(g.date)}</span>
                  <span className="text-faint">· {g.items.length} 条</span>
                </div>
                {g.items.map((l) => {
                  const mid = memberIdOfLog(l.days_before)
                  return (
                    <LogRow key={l.id} log={l} sub={subMap.get(l.subscription_id)} subsLoading={subs.isLoading}
                      member={mid !== null ? { id: mid, data: memberMap.get(mid), loading: members.isLoading } : undefined} />
                  )
                })}
              </div>
            ))}
          </div>
          {(q.data?.length ?? 0) >= limit && limit < LOG_MAX && (
            <div className="border-t border-line px-5 py-3 text-center">
              <Button variant="ghost" size="sm" loading={q.isFetching} onClick={onMore}>加载更多</Button>
            </div>
          )}
        </>
      )}
    </Card>
  )
}

function LogRow({ log, sub, subsLoading, member }: {
  log: NotifyLog
  sub?: Subscription
  subsLoading: boolean
  /** 车费催缴的记录才有：车友 id 和查到的车友 */
  member?: { id: number; data?: ShareMember; loading: boolean }
}) {
  const [open, setOpen] = useState(false)
  const ok = log.status === 'sent'
  const ev = eventLabel(log.days_before)
  const msg = cleanMessage(log.message || '')
  const long = msg.split('\n').length > 2 || msg.length > 120
  const d = parseServerTime(log.sent_at)
  const time = Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  const channelName = log.channel && !log.channel.startsWith('multi:') ? (CHANNELS[log.channel as ChannelKey]?.name ?? log.channel) : null
  const merged = !!log.event_key
  const name = merged ? `${log.count ?? 1} 件事` : sub?.name ?? (subsLoading ? '…' : `已删除的订阅 #${log.subscription_id}`)

  return (
    <div className="flex gap-3 rounded-[var(--radius-card)] px-3 py-2.5 transition-colors hover:bg-surface-2">
      {!merged && <SubIcon icon={sub?.icon} name={sub?.name ?? '?'} size={36} />}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className={cn('max-w-full truncate text-[16px] font-semibold', sub || merged ? 'text-fg' : 'text-muted')}>{name}</span>
          {!merged && <Badge tone={ev.tone}>{ev.text}</Badge>}
          {!merged && member && (
            member.data
              ? <span className="max-w-full truncate text-[13px] text-soft">车友 {member.data.name}</span>
              : !member.loading && <span className="text-[13px] text-faint">已删除的车友 #{member.id}</span>
          )}
          {channelName && <Badge tone="muted">{channelName}</Badge>}
          <span className="ml-auto flex items-center gap-2">
            <Badge tone={ok ? 'ok' : 'late'} dot>{ok ? '已发送' : '失败'}</Badge>
            <Tip content={dateTime(log.sent_at)}>
              <span className="num cursor-default text-[13px] text-faint">{time}</span>
            </Tip>
          </span>
        </div>
        {msg && (
          <p className={cn(
            'mt-1 text-[14px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]',
            ok ? 'text-muted' : 'text-late',
            !open && long && 'line-clamp-2',
          )}>
            {msg}
          </p>
        )}
        {long && (
          <button type="button" onClick={() => setOpen((v) => !v)} className="mt-1 inline-flex items-center gap-0.5 text-[13px] text-faint hover:text-soft">
            {open ? '收起' : '展开全文'}
            <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} />
          </button>
        )}
      </div>
    </div>
  )
}
