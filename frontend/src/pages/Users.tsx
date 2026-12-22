import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Ban, Check, Crown, Hourglass, KeyRound, MailWarning, MoreHorizontal, RefreshCw, Search, ShieldMinus, ShieldPlus, Trash2,
  UserCheck, UserPlus, UserX, Users as UsersIcon,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import type { AdminUser } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, StatCard } from '@/components/ui/Card'
import { useConfirm } from '@/components/ui/Dialog'
import { Input } from '@/components/ui/Field'
import { Badge, EmptyState, Menu, PageHeader, Skeleton, Tabs, Tip, type MenuItem } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { dateTime, shortDate } from '@/lib/format'
import { errText } from '@/pages/settings/kit'
import { CreateUserDialog, ResetPasswordDialog, USERS_KEY } from '@/pages/users/UserDialogs'

type Filter = 'all' | 'admin' | 'disabled' | 'unverified'

function ymd(iso: string) {
  return iso.slice(0, 10)
}

export default function UsersPage() {
  const { user: me } = useAuth()
  const qc = useQueryClient()
  const confirm = useConfirm()
  const q = useQuery({ queryKey: USERS_KEY, queryFn: () => api.get<AdminUser[]>('/api/admin/users') })
  const [creating, setCreating] = useState(false)
  const [resetting, setResetting] = useState<AdminUser | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [kw, setKw] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)

  const users = useMemo(() => q.data || [], [q.data])
  const stats = useMemo(() => ({
    total: users.length,
    admins: users.filter((u) => u.is_admin).length,
    pending: users.filter((u) => !u.is_approved),
    disabled: users.filter((u) => !u.is_active).length,
    unverified: users.filter((u) => !u.email_verified).length,
    subs: users.reduce((n, u) => n + u.subscription_count, 0),
  }), [users])

  // 待审核的单独放在上面，下面的列表只放已通过的
  const approved = useMemo(() => users.filter((u) => u.is_approved), [users])
  const tabCount = {
    admin: approved.filter((u) => u.is_admin).length,
    disabled: approved.filter((u) => !u.is_active).length,
    unverified: approved.filter((u) => !u.email_verified).length,
  }

  const shown = useMemo(() => {
    const k = kw.trim().toLowerCase()
    return approved
      .filter((u) => filter === 'all' || (filter === 'admin' && u.is_admin) || (filter === 'disabled' && !u.is_active) || (filter === 'unverified' && !u.email_verified))
      .filter((u) => !k || u.username.toLowerCase().includes(k) || u.email.toLowerCase().includes(k))
  }, [approved, filter, kw])

  const patch = async (u: AdminUser, body: Partial<Pick<AdminUser, 'is_admin' | 'is_active' | 'is_approved'>>, okText: string) => {
    setBusyId(u.id)
    try {
      await api.patch<AdminUser>(`/api/admin/users/${u.id}`, body)
      await qc.invalidateQueries({ queryKey: USERS_KEY })
      toast.success(okText)
    } catch (err) {
      toast.error(errText(err))
    } finally {
      setBusyId(null)
    }
  }

  const approve = (u: AdminUser) => patch(u, { is_approved: true }, `已通过「${u.username}」的注册申请`)

  const toggleAdmin = async (u: AdminUser) => {
    const ok = await confirm(u.is_admin
      ? { title: `取消「${u.username}」的管理员身份？`, desc: '取消后该用户只能管理自己的订阅，不能再访问用户管理和整站备份。', confirmText: '取消管理员' }
      : { title: `把「${u.username}」设为管理员？`, desc: '管理员可以管理所有用户（包括删除）、查看全站日志并导出整站备份，请只授予信任的人。', confirmText: '设为管理员' })
    if (ok) patch(u, { is_admin: !u.is_admin }, u.is_admin ? `已取消「${u.username}」的管理员身份` : `「${u.username}」现在是管理员`)
  }

  const toggleActive = async (u: AdminUser) => {
    if (u.is_active) {
      const ok = await confirm({
        title: `停用「${u.username}」？`,
        desc: '停用后该用户无法登录，也不会再收到续费提醒。数据会保留，随时可以重新启用。',
        confirmText: '停用',
        danger: true,
      })
      if (!ok) return
    }
    patch(u, { is_active: !u.is_active }, u.is_active ? `已停用「${u.username}」` : `已启用「${u.username}」`)
  }

  const remove = async (u: AdminUser, reject = false) => {
    const ok = await confirm({
      title: reject ? `拒绝并删除「${u.username}」的注册？` : `删除用户「${u.username}」？`,
      desc: reject
        ? '会删除这个待审核账号，对方需要重新注册。此操作不能撤销。'
        : `会同时删除该用户的 ${u.subscription_count} 个订阅，以及自定义分类、付款方式、通知记录和 API 令牌，不能恢复。`,
      confirmText: reject ? '拒绝并删除' : '删除用户',
      danger: true,
    })
    if (!ok) return
    setBusyId(u.id)
    try {
      await api.del(`/api/admin/users/${u.id}`)
      await qc.invalidateQueries({ queryKey: USERS_KEY })
      toast.success(reject ? `已拒绝「${u.username}」` : `已删除用户「${u.username}」`)
    } catch (err) {
      toast.error(errText(err, '删除失败'))
    } finally {
      setBusyId(null)
    }
  }

  const menuFor = (u: AdminUser): (MenuItem | 'sep')[] => {
    const self = u.id === me?.id
    const lastAdmin = u.is_admin && stats.admins <= 1
    return [
      {
        label: u.is_admin ? '取消管理员' : '设为管理员',
        icon: u.is_admin ? <ShieldMinus /> : <ShieldPlus />,
        onSelect: () => toggleAdmin(u),
        disabled: u.is_admin && lastAdmin,
      },
      {
        label: u.is_active ? '停用账号' : '启用账号',
        icon: u.is_active ? <UserX /> : <UserCheck />,
        onSelect: () => toggleActive(u),
        disabled: u.is_active && (self || lastAdmin),
      },
      { label: '重置密码', icon: <KeyRound />, onSelect: () => setResetting(u) },
      'sep',
      { label: '删除用户', icon: <Trash2 />, onSelect: () => remove(u), danger: true, disabled: self || lastAdmin },
    ]
  }

  return (
    <div>
      <PageHeader
        title="用户管理"
        desc={q.data ? `共 ${stats.total} 个用户，合计 ${stats.subs} 个订阅` : '管理可以登录这台服务器的账号'}
        actions={
          <>
            <Tip content="刷新">
              <Button variant="ghost" size="icon" aria-label="刷新" onClick={() => q.refetch()} disabled={q.isFetching}>
                <RefreshCw className={cn('size-4', q.isFetching && 'animate-spin')} />
              </Button>
            </Tip>
            <Button variant="primary" icon={<UserPlus className="size-4" />} onClick={() => setCreating(true)}>新建用户</Button>
          </>
        }
      />

      {/* 手机：紧凑的统计条 */}
      <Card className="grid grid-cols-4 divide-x divide-line sm:hidden">
        {[
          { label: '用户', value: stats.total, tone: 'text-fg' },
          { label: '管理员', value: stats.admins, tone: 'text-info' },
          { label: '待审核', value: stats.pending.length, tone: stats.pending.length ? 'text-soon' : 'text-fg' },
          { label: '已停用', value: stats.disabled, tone: stats.disabled ? 'text-late' : 'text-fg' },
        ].map((x) => (
          <div key={x.label} className="px-2 py-3 text-center">
            <div className={cn('num text-[20px] leading-none font-semibold', q.isLoading ? 'text-faint' : x.tone)}>{q.isLoading ? '–' : x.value}</div>
            <div className="mt-1.5 text-[12px] text-muted">{x.label}</div>
          </div>
        ))}
      </Card>

      <div className="hidden gap-4 sm:grid sm:grid-cols-2 xl:grid-cols-4">
        {q.isLoading ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[118px] rounded-[var(--radius-card)]" />) : (
          <>
            <StatCard label="全部用户" value={stats.total} hint={`${stats.total - stats.disabled} 个可正常登录`} icon={<UsersIcon />} />
            <StatCard label="管理员" value={stats.admins} hint={stats.admins <= 1 ? '至少保留一个' : '可管理全站'} icon={<Crown />} tone="info" />
            <StatCard label="待审核" value={stats.pending.length} hint={stats.pending.length ? '在下方处理' : '没有待处理的申请'} icon={<Hourglass />} tone={stats.pending.length ? 'soon' : 'default'} />
            <StatCard label="已停用" value={stats.disabled} hint={stats.unverified ? `${stats.unverified} 个邮箱未验证` : '无法登录的账号'} icon={<Ban />} tone={stats.disabled ? 'late' : 'default'} />
          </>
        )}
      </div>

      {q.isError && (
        <Card className="mt-6 p-5 text-[14px] text-late">{errText(q.error, '用户列表加载失败')}</Card>
      )}

      {/* 待审核：服务器开启了注册审核，新用户要管理员通过后才能登录 */}
      {stats.pending.length > 0 && (
        <Card className="mt-6 border-soon/30">
          <CardHeader
            title={<span className="flex items-center gap-2"><span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-soon opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-soon" /></span>等待审核 · {stats.pending.length}</span>}
            desc="服务器开启了注册审核，新注册的用户需要你通过后才能登录"
          />
          <div className="space-y-2 px-3 pb-3 sm:px-4 sm:pb-4">
            {stats.pending.map((u) => (
              <div key={u.id} className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-soon/20 bg-soon-soft/50 p-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar name={u.username} tone="soon" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="truncate text-sm font-medium text-fg">{u.username}</span>
                      {!u.email_verified && <Badge tone="late"><MailWarning className="size-3" />邮箱未验证</Badge>}
                    </div>
                    <div className="truncate text-[13px] text-muted">{u.email} · {dateTime(u.created_at)} 注册</div>
                  </div>
                </div>
                <div className="flex shrink-0 gap-2 self-end sm:self-auto">
                  <Button variant="danger" size="sm" icon={<UserX className="size-3.5" />} disabled={busyId === u.id} onClick={() => remove(u, true)}>拒绝</Button>
                  <Button variant="primary" size="sm" icon={<Check className="size-3.5" />} loading={busyId === u.id} onClick={() => approve(u)}>通过</Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card className="mt-6">
        <div className="flex flex-col gap-3 px-4 pt-4 pb-3 sm:px-5 md:flex-row md:items-center md:justify-between">
          <div className="-mx-1 overflow-x-auto px-1 [scrollbar-width:none]">
            <Tabs
              value={filter}
              onChange={(v) => setFilter(v as Filter)}
              items={[
                { value: 'all', label: '全部', count: approved.length },
                { value: 'admin', label: '管理员', count: tabCount.admin },
                { value: 'disabled', label: '已停用', count: tabCount.disabled },
                ...(tabCount.unverified ? [{ value: 'unverified', label: '未验证', count: tabCount.unverified }] : []),
              ]}
            />
          </div>
          <div className="relative md:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
            <Input value={kw} onChange={(e) => setKw(e.target.value)} placeholder="搜索用户名或邮箱" className="pl-9" aria-label="搜索用户" />
          </div>
        </div>

        {q.isLoading ? (
          <div className="space-y-2 px-5 pb-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>
        ) : shown.length === 0 ? (
          <EmptyState icon={<UsersIcon />} title={kw ? '没有匹配的用户' : '这里还没有用户'} desc={kw ? '换个关键词试试' : undefined} />
        ) : (
          <>
            {/* 桌面：表格 */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-[14px]">
                <thead>
                  <tr className="border-y border-line bg-surface-2/40 text-left text-[13px] text-faint">
                    <th className="py-2 pr-3 pl-5 font-medium">用户</th>
                    <th className="px-3 py-2 font-medium">身份</th>
                    <th className="px-3 py-2 font-medium">状态</th>
                    <th className="px-3 py-2 text-right font-medium">订阅</th>
                    <th className="px-3 py-2 font-medium">注册时间</th>
                    <th className="w-12 py-2 pr-5 pl-3"><span className="sr-only">操作</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {shown.map((u) => (
                    <tr key={u.id} className={cn('transition-colors hover:bg-surface-2/50', !u.is_active && 'opacity-70')}>
                      <td className="py-3 pr-3 pl-5">
                        <div className="flex items-center gap-3">
                          <Avatar name={u.username} tone={u.is_admin ? 'accent' : 'default'} />
                          <div className="min-w-0 max-w-[300px]">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-medium text-fg">{u.username}</span>
                              {u.id === me?.id && <Badge tone="info">你</Badge>}
                            </div>
                            <div className="flex min-w-0 items-center gap-1 text-[13px] text-muted">
                              <span className="truncate">{u.email}</span>
                              {!u.email_verified && <Tip content="邮箱未验证"><MailWarning className="size-3.5 shrink-0 text-late" aria-label="邮箱未验证" /></Tip>}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">{u.is_admin ? <Badge tone="accent"><Crown className="size-3" />管理员</Badge> : <span className="text-muted">成员</span>}</td>
                      <td className="px-3 py-3"><StatusBadge u={u} /></td>
                      <td className="num px-3 py-3 text-right text-fg">{u.subscription_count}</td>
                      <td className="num px-3 py-3 text-muted"><Tip content={dateTime(u.created_at)}><span className="cursor-default">{shortDate(ymd(u.created_at))}</span></Tip></td>
                      <td className="py-3 pr-5 pl-3 text-right">
                        <Menu trigger={<Button variant="ghost" size="icon-sm" aria-label={`管理 ${u.username}`} disabled={busyId === u.id}><MoreHorizontal className="size-4" /></Button>} items={menuFor(u)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* 手机：卡片 */}
            <div className="space-y-2 px-3 pb-3 md:hidden">
              {shown.map((u) => (
                <div key={u.id} className={cn('rounded-[var(--radius-card)] border border-line bg-surface-2/40 p-3', !u.is_active && 'opacity-75')}>
                  <div className="flex items-start gap-3">
                    <Avatar name={u.username} tone={u.is_admin ? 'accent' : 'default'} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-fg">{u.username}</span>
                        {u.id === me?.id && <Badge tone="info">你</Badge>}
                      </div>
                      <div className="truncate text-[13px] text-muted">{u.email}</div>
                    </div>
                    <Menu trigger={<Button variant="ghost" size="icon-sm" aria-label={`管理 ${u.username}`} disabled={busyId === u.id}><MoreHorizontal className="size-4" /></Button>} items={menuFor(u)} />
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pl-12">
                    {u.is_admin && <Badge tone="accent"><Crown className="size-3" />管理员</Badge>}
                    <StatusBadge u={u} />
                    {!u.email_verified && <Badge tone="late"><MailWarning className="size-3" />未验证</Badge>}
                    <span className="num ml-auto text-[13px] text-faint">{u.subscription_count} 个订阅 · {shortDate(ymd(u.created_at))}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      <CreateUserDialog open={creating} onClose={() => setCreating(false)} />
      <ResetPasswordDialog target={resetting} onClose={() => setResetting(null)} />
    </div>
  )
}

function StatusBadge({ u }: { u: AdminUser }) {
  if (!u.is_approved) return <Badge tone="soon" dot>待审核</Badge>
  if (!u.is_active) return <Badge tone="late" dot>已停用</Badge>
  return <Badge tone="ok" dot>正常</Badge>
}

function Avatar({ name, tone = 'default' }: { name: string; tone?: 'default' | 'accent' | 'soon' }) {
  const cls = { default: 'bg-surface-3 text-soft', accent: 'bg-accent-soft text-accent-strong', soon: 'bg-soon-soft text-soon' }[tone]
  return <div className={cn('grid size-9 shrink-0 place-items-center rounded-full text-[14px] font-semibold', cls)}>{name.charAt(0).toUpperCase()}</div>
}
