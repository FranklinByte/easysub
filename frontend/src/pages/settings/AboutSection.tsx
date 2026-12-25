import { useQuery } from '@tanstack/react-query'
import { ExternalLink, GitFork, Github, Heart, Server } from 'lucide-react'
import type { ReactNode } from 'react'
import { api } from '@/api/client'
import type { Health } from '@/api/types'
import { Logo } from '@/components/layout/AppShell'
import { Card } from '@/components/ui/Card'
import { Badge, Skeleton } from '@/components/ui/misc'
import { KV, Panel } from './kit'

interface SystemInfo {
  version: string
  db_configured: boolean
  server_time: string
  timezone: string
  reminder_scan_time: string
  your_subscriptions: number
  your_active: number
  telegram_enabled: boolean
  total_users?: number
  total_subscriptions?: number
}

const UPSTREAM = 'https://github.com/suyijun8182/easysub'
const FORK = 'https://github.com/FranklinByte/easysub'

/** 服务器本地时间（不带时区的 ISO），只换个好读的格式，不做时区换算 */
function serverTime(s: string | undefined) {
  if (!s) return '—'
  return s.replace('T', ' ').slice(0, 19)
}

export function AboutSection() {
  const info = useQuery({ queryKey: ['system', 'info'], queryFn: () => api.get<SystemInfo>('/api/system/info') })
  const health = useQuery({ queryKey: ['health'], queryFn: () => api.get<Health>('/api/health') })
  const version = info.data?.version || health.data?.version
  const healthy = health.data?.status === 'ok'

  return (
    <div className="space-y-5">
      <Card className="relative overflow-hidden p-6">
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-accent/10 via-transparent to-info/5" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Logo />
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {version ? <Badge tone="accent" className="num">v{version}</Badge> : <Skeleton className="h-[22px] w-20" />}
              {health.data && <Badge tone={healthy ? 'ok' : 'late'} dot>{healthy ? '服务运行正常' : '服务异常'}</Badge>}
            </div>
            <p className="mt-3 max-w-md text-[14px] leading-relaxed text-muted">
              要付的、要收的、要保号的，都在这里。数据只存在你自己的服务器上。
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:items-end">
            <LinkButton href={FORK} icon={<GitFork />}>本分支 FranklinByte/easysub</LinkButton>
            <LinkButton href={UPSTREAM} icon={<Github />}>上游项目 suyijun8182/easysub</LinkButton>
          </div>
        </div>
        <div className="relative mt-5 flex items-start gap-2 border-t border-line pt-4 text-[13px] leading-relaxed text-faint">
          <Heart className="mt-0.5 size-3.5 shrink-0 text-late" />
          <span>
            基于开源项目 <a href={UPSTREAM} target="_blank" rel="noopener noreferrer" className="text-soft underline-offset-2 hover:text-fg hover:underline">easysub</a> 修改。
            本分支独立维护，界面用 React 重写，版本号格式为「上游版本-local.N」，更新请以本分支为准。
          </span>
        </div>
      </Card>

      <Panel icon={<Server />} title="系统信息" desc="服务器当前的运行状态">
        {info.isLoading ? (
          <div className="space-y-3">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-5" />)}</div>
        ) : info.isError || !info.data ? (
          <p className="text-[14px] text-late">系统信息加载失败</p>
        ) : (
          <KV items={[
            { k: '版本', v: <span className="font-mono">{info.data.version}</span> },
            { k: '数据库', v: info.data.db_configured ? <span className="inline-flex items-center gap-1.5 text-ok"><span className="size-1.5 rounded-full bg-ok" />已连接</span> : <span className="text-late">未连接</span> },
            { k: '服务器时间', v: serverTime(info.data.server_time) },
            { k: '时区', v: info.data.timezone },
            { k: '每日提醒扫描', v: info.data.reminder_scan_time },
            { k: '我的订阅', v: `${info.data.your_active} 个启用 / 共 ${info.data.your_subscriptions} 个` },
            { k: '用户总数', v: info.data.total_users, hidden: info.data.total_users == null },
            { k: '全站订阅数', v: info.data.total_subscriptions, hidden: info.data.total_subscriptions == null },
          ]} />
        )}
      </Panel>
    </div>
  )
}

function LinkButton({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex h-9 max-w-full items-center gap-2 rounded-[var(--radius-ctl)] border border-line bg-surface-3/80 px-3.5 text-[14px] text-fg transition-colors hover:border-line-strong hover:bg-surface-3 [&>svg]:size-4 [&>svg]:shrink-0"
    >
      {icon}
      <span className="truncate">{children}</span>
      <ExternalLink className="text-faint" />
    </a>
  )
}
