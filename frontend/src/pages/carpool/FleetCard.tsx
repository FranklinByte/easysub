// 一个母号一张卡：母号续费 + 订阅时间 + 收支 + 车友列表（桌面表格 / 手机卡片）
import { useMutation } from '@tanstack/react-query'
import {
  Armchair, CalendarHeart, CalendarPlus, Ellipsis, HandCoins, History, Pencil, RefreshCw, Trash2, UserCheck, UserMinus, UserPlus, UserRoundPlus,
} from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { useInvalidateSubscriptionData } from '@/api/hooks'
import type { ShareMember, Subscription } from '@/api/types'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Field'
import { Badge, Menu, StatusBadge, Tip, type MenuItem } from '@/components/ui/misc'
import { todayYMD } from '@/lib/billing'
import { cn } from '@/lib/cn'
import { cycleSuffix, daysText, money, shortDate, subStatus, type SubStatus } from '@/lib/format'
import { fullDate, memberStatus, round2, sinceText, type Fleet, type MemberStatus } from './model'
import { MemberAmount, MemberAvatar, MemberBadge, MemberDue, memberDueText } from './parts'

export interface MemberHandlers {
  onPay: (m: ShareMember, sub: Subscription) => void
  onHistory: (m: ShareMember, sub: Subscription) => void
  onEdit: (m: ShareMember, sub: Subscription) => void
  onToggle: (m: ShareMember) => void
  onDelete: (m: ShareMember) => void
  /** 空位有人上车：填上车友信息 */
  onFill: (m: ShareMember, sub: Subscription) => void
}

const subDayTone: Record<SubStatus, string> = {
  late: 'text-late', soon: 'text-soon', ok: 'text-muted', paused: 'text-faint', lifetime: 'text-info', none: 'text-faint',
}

// 车友表格列：md 不含「已收」列（并到名字下面），xl 单独一列
const COLS = 'md:grid-cols-[minmax(0,1fr)_100px_172px_188px] xl:grid-cols-[minmax(0,1fr)_100px_172px_128px_188px]'

export function FleetCard({ fleet, base, highlight, h, onRenew, onAdd, onAddVacant }: {
  fleet: Fleet
  base: string
  highlight?: boolean
  h: MemberHandlers
  onRenew: (s: Subscription) => void
  onAdd: (s: Subscription) => void
  onAddVacant: (s: Subscription) => void
}) {
  const { sub, members } = fleet
  const today = todayYMD()
  const st = subStatus(sub)
  const recurring = sub.billing_type === 'recurring'
  const showBase = sub.currency !== base && sub.amount > 0 && sub.amount_in_base != null

  return (
    <Card
      id={`fleet-${sub.id}`}
      className={cn('scroll-mt-20 overflow-hidden transition-[box-shadow,border-color] duration-500 lg:scroll-mt-6', highlight && 'border-accent ring-2 ring-accent/40')}
    >
      {/* 母号 */}
      <div className="flex flex-col gap-3 px-4 pt-4 pb-3 sm:px-5 md:flex-row md:items-start md:gap-5">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <SubIcon icon={sub.icon} name={sub.name} size={44} className={cn(!sub.is_active && 'opacity-50 grayscale')} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h2 className={cn('max-w-full truncate text-[16px] font-semibold tracking-tight', sub.is_active ? 'text-fg' : 'text-muted')}>{sub.name}</h2>
              {sub.plan && <span className="max-w-full truncate text-[13px] text-muted">{sub.plan}</span>}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-faint">
              <span>
                {fleet.active.length} 位在车
                {fleet.vacant.length > 0 && <span className="text-info"> · {fleet.vacant.length} 个空位</span>}
                {members.length > fleet.active.length + fleet.vacant.length ? ` · ${members.length - fleet.active.length - fleet.vacant.length} 位已下车` : ''}
              </span>
              {!sub.is_active && <Badge tone="muted">母号已停用，不发车费提醒</Badge>}
            </div>
            <SubscribedOn sub={sub} today={today} />
          </div>
        </div>

        {/* 母号续费 */}
        <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-2/60 px-3 py-2.5 md:w-[300px] md:shrink-0">
          <div className="min-w-0 flex-1">
            <div className="text-[11.5px] text-faint">母号续费</div>
            {recurring ? (
              <>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="num text-[14px] font-medium text-fg">{sub.next_renewal_date ? shortDate(sub.next_renewal_date) : '未设日期'}</span>
                  {sub.next_renewal_date && st !== 'paused' && <span className={cn('text-[12px]', subDayTone[st])}>{daysText(sub.next_renewal_date)}</span>}
                  <StatusBadge status={st} />
                </div>
                <div className="num mt-0.5 truncate text-[12px] text-muted">
                  {money(sub.amount, sub.currency)}{cycleSuffix(sub.cycle, sub.cycle_count)}
                  {showBase && <span className="text-faint"> · ≈ {money(sub.amount_in_base, base)}</span>}
                </div>
              </>
            ) : (
              <div className="mt-0.5 text-[13px] text-soft">买断 · {money(sub.amount, sub.currency)}</div>
            )}
          </div>
          {recurring && (
            <Button size="sm" variant={st === 'late' ? 'danger' : 'secondary'} icon={<RefreshCw className="size-3.5" />} onClick={() => onRenew(sub)}>续费</Button>
          )}
        </div>
      </div>

      <Balance fleet={fleet} base={base} />

      {/* 车友 */}
      <div className="border-t border-line">
        <div className={cn('hidden items-center gap-3 border-b border-line px-5 py-2 text-[12px] text-faint md:grid', COLS)}>
          <span>车友</span>
          <span className="text-right">车费</span>
          <span>下次缴费</span>
          <span className="hidden xl:block">已收</span>
          <span className="text-right">操作</span>
        </div>
        <div className="divide-y divide-line">
          {members.map((m) => (m.vacant && m.is_active
            ? <VacantRow key={m.id} m={m} sub={sub} base={base} h={h} />
            : <MemberRow key={m.id} m={m} sub={sub} base={base} today={today} h={h} />))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2 sm:px-4">
        <div className="flex flex-wrap items-center gap-1">
          <Button variant="ghost" size="sm" icon={<UserPlus className="size-3.5" />} onClick={() => onAdd(sub)}>添加车友</Button>
          <Button variant="ghost" size="sm" icon={<Armchair className="size-3.5" />} onClick={() => onAddVacant(sub)}>添加空位</Button>
        </div>
        <Link to={`/subscriptions?edit=${sub.id}`} className="rounded-lg px-2 py-1 text-[12px] text-muted hover:bg-surface-3 hover:text-fg">编辑母号</Link>
      </div>
    </Card>
  )
}

/** 订阅时间：用户自己填的开通日期，续费不会改动 */
function SubscribedOn({ sub, today }: { sub: Subscription; today: string }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(sub.subscribed_on || '')
  const invalidate = useInvalidateSubscriptionData()
  const save = useMutation({
    mutationFn: (v: string | null) => api.put<Subscription>(`/api/subscriptions/${sub.id}`, { subscribed_on: v }),
    onSuccess: (s) => {
      toast.success(s.subscribed_on ? `已记下订阅时间：${fullDate(s.subscribed_on)}` : '已清除订阅时间')
      invalidate()
      setEditing(false)
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const start = () => { setValue(sub.subscribed_on || ''); setEditing(true) }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (value && value > today) { toast.error('订阅时间不能晚于今天'); return }
    if ((value || null) === (sub.subscribed_on || null)) { setEditing(false); return }
    save.mutate(value || null)
  }

  if (editing) {
    return (
      <form onSubmit={submit} className="mt-2 flex flex-wrap items-center gap-2">
        <Input type="date" value={value} max={today} onChange={(e) => setValue(e.target.value)} aria-label="订阅时间" autoFocus
          className="h-8 w-[156px]" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setEditing(false) } }} />
        <Button type="submit" size="sm" variant="primary" loading={save.isPending}>保存</Button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>取消</Button>
      </form>
    )
  }
  if (!sub.subscribed_on) {
    return (
      <button type="button" onClick={start} className="mt-1.5 inline-flex items-center gap-1 rounded-md text-[12px] text-accent-strong hover:underline">
        <CalendarPlus className="size-3.5" />填写订阅时间
      </button>
    )
  }
  const since = sinceText(sub.subscribed_on, today)
  return (
    <div className="group/so mt-1.5 flex min-w-0 items-center gap-1.5 text-[12.5px] text-soft">
      <CalendarHeart className="size-3.5 shrink-0 text-faint" />
      <span className="truncate">订阅于 <span className="num">{fullDate(sub.subscribed_on)}</span>{since && <span className="text-muted"> · {since}</span>}</span>
      <Tip content="修改订阅时间">
        <button type="button" onClick={start} aria-label="修改订阅时间"
          className="grid size-6 shrink-0 place-items-center rounded-md text-faint transition-opacity hover:bg-surface-3 hover:text-fg md:opacity-0 md:group-hover/so:opacity-100 md:focus-visible:opacity-100">
          <Pencil className="size-3" />
        </button>
      </Tip>
    </div>
  )
}

/** 收支：车友每月车费 vs 母号每月成本；进度条是车费覆盖成本的比例 */
function Balance({ fleet, base }: { fleet: Fleet; base: string }) {
  const { income, cost, net } = fleet
  const pct = cost > 0 ? (income / cost) * 100 : income > 0 ? 100 : 0
  return (
    <div className="px-4 pb-4 sm:px-5">
      <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-line bg-line">
        <BalanceCell label="车友月收入" value={money(income, base)} tip="在车车友的车费折算成每月、换成基准货币后的合计" />
        <BalanceCell label="母号月成本" value={cost > 0 ? money(cost, base) : '—'} tip={cost > 0 ? '母号的费用折算成每月' : '母号已停用或是买断，不计成本'} />
        <BalanceCell
          label={net >= 0 ? '每月结余' : '每月自付'}
          value={money(Math.abs(net), base)}
          tone={net >= 0 ? 'text-ok' : 'text-soft'}
          tip={net >= 0 ? '车费超出母号成本的部分' : '车费不够母号成本，你自己要出的部分'}
        />
      </div>
      {cost > 0 && (
        <Tip content={`车费覆盖了母号成本的 ${Math.round(pct)}%`}>
          <div className="mt-2 flex cursor-default items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3" role="meter" aria-label="车费覆盖母号成本" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(pct))}>
              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, pct)}%` }} />
            </div>
            <span className="num shrink-0 text-[11.5px] text-faint">回本 {Math.round(pct)}%</span>
          </div>
        </Tip>
      )}
      {fleet.potential > 0 && (
        <p className="mt-2 flex items-start gap-1.5 text-[12px] text-muted">
          <Armchair className="mt-px size-3.5 shrink-0 text-info" />
          <span>
            还有 {fleet.vacant.length} 个空位，坐满后每月再多收 <span className="num text-soft">{money(fleet.potential, base)}</span>
            {cost > 0 && <>，{net + fleet.potential >= 0 ? '结余' : '自付'} <span className="num text-soft">{money(Math.abs(round2(net + fleet.potential)), base)}</span></>}
          </span>
        </p>
      )}
    </div>
  )
}

function BalanceCell({ label, value, tone = 'text-fg', tip }: { label: string; value: string; tone?: string; tip: string }) {
  return (
    <Tip content={tip}>
      <div className="min-w-0 cursor-default bg-surface-2/80 px-2.5 py-2 sm:px-3.5">
        <div className="truncate text-[11.5px] text-faint">{label}</div>
        <div className={cn('num mt-0.5 truncate text-[14px] font-semibold sm:text-[15px]', tone)}>{value}</div>
      </div>
    </Tip>
  )
}

function memberMenu(m: ShareMember, sub: Subscription, st: MemberStatus, h: MemberHandlers): (MenuItem | 'sep')[] {
  const items: (MenuItem | 'sep')[] = []
  if (st === 'off') items.push({ label: '补记一笔收款', icon: <HandCoins />, onSelect: () => h.onPay(m, sub) })
  items.push(
    { label: m.is_active ? '下车' : '重新上车', icon: m.is_active ? <UserMinus /> : <UserCheck />, onSelect: () => h.onToggle(m) },
    'sep',
    { label: '删除车友', icon: <Trash2 />, danger: true, onSelect: () => h.onDelete(m) },
  )
  return items
}

function MemberRow({ m, sub, base, today, h }: { m: ShareMember; sub: Subscription; base: string; today: string; h: MemberHandlers }) {
  const st = memberStatus(m, today)
  const off = st === 'off'
  const urgent = st === 'late' || st === 'soon'
  const paid = m.payment_count ? `已收 ${money(m.total_paid_in_base, base)} · ${m.payment_count} 笔` : '还没有收款记录'
  const last = m.last_paid_on ? `上次 ${shortDate(m.last_paid_on)}` : ''

  const primary = off ? (
    <Button size="sm" variant="secondary" icon={<UserCheck className="size-3.5" />} onClick={() => h.onToggle(m)}>上车</Button>
  ) : (
    <Button size="sm" variant={urgent ? 'primary' : 'secondary'} icon={<HandCoins className="size-3.5" />} onClick={() => h.onPay(m, sub)}>已收款</Button>
  )
  const icons = (
    <>
      <Tip content="收款记录">
        <Button variant="ghost" size="icon-sm" aria-label={`${m.name} 的收款记录`} onClick={() => h.onHistory(m, sub)}><History className="size-3.5" /></Button>
      </Tip>
      <Tip content="编辑">
        <Button variant="ghost" size="icon-sm" aria-label={`编辑 ${m.name}`} onClick={() => h.onEdit(m, sub)}><Pencil className="size-3.5" /></Button>
      </Tip>
      <Menu
        items={memberMenu(m, sub, st, h)}
        trigger={<Button variant="ghost" size="icon-sm" aria-label={`${m.name} 的更多操作`}><Ellipsis className="size-4" /></Button>}
      />
    </>
  )

  return (
    <div className={cn('relative', off && 'bg-surface-2/30')}>
      {urgent && <span className={cn('absolute inset-y-2 left-0 w-[3px] rounded-r', st === 'late' ? 'bg-late' : 'bg-soon')} aria-hidden />}

      {/* 桌面：表格行 */}
      <div className={cn('hidden items-center gap-3 px-5 py-2.5 md:grid', COLS)}>
        <div className={cn('flex min-w-0 items-center gap-3', off && 'opacity-60')}>
          <MemberAvatar name={m.name} off={off} />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className={cn('truncate text-sm font-medium', off ? 'text-muted' : 'text-fg')}>{m.name}</span>
              {m.notes && <Tip content={<span className="whitespace-pre-wrap">{m.notes}</span>}><span className="shrink-0 cursor-default rounded border border-line px-1 text-[10.5px] leading-4 text-faint">备注</span></Tip>}
            </div>
            {m.contact && <div className="truncate text-[12px] text-muted">{m.contact}</div>}
            <div className="num truncate text-[11.5px] text-faint xl:hidden">{paid}{last && ` · ${last}`}</div>
          </div>
        </div>
        <MemberAmount m={m} base={base} className={cn(off && 'opacity-60')} />
        <div className={cn('flex min-w-0 items-center justify-between gap-2', off && 'opacity-60')}>
          <MemberDue m={m} st={st} />
          <MemberBadge status={st} />
        </div>
        <div className={cn('hidden min-w-0 xl:block', off && 'opacity-60')}>
          {m.payment_count ? (
            <>
              <div className="num truncate text-[13px] text-fg">{money(m.total_paid_in_base, base)}<span className="ml-1 text-[11.5px] text-faint">{m.payment_count} 笔</span></div>
              <div className="num truncate text-[11.5px] text-faint">{last || '—'}</div>
            </>
          ) : <div className="text-[12px] text-faint">还没收过</div>}
        </div>
        <div className="flex items-center justify-end gap-0.5">
          <span className="mr-1">{primary}</span>
          {icons}
        </div>
      </div>

      {/* 手机：卡片 */}
      <div className="px-4 py-3 md:hidden">
        <div className={cn('flex items-start gap-3', off && 'opacity-60')}>
          <MemberAvatar name={m.name} off={off} size={36} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <span className={cn('truncate text-[14px] font-medium', off ? 'text-muted' : 'text-fg')}>{m.name}</span>
              <MemberBadge status={st} />
            </div>
            {m.contact && <div className="truncate text-[12px] text-muted">{m.contact}</div>}
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[12.5px]">
              <span className="num font-semibold text-fg">
                {m.amount > 0 ? money(m.amount, m.currency) : <span className="text-ok">免费</span>}
                <span className="text-[11px] font-normal text-faint">{cycleSuffix(m.cycle, m.cycle_count)}</span>
              </span>
              <span className="text-line-strong">·</span>
              <span className="num text-soft">{m.next_due_date ? shortDate(m.next_due_date) : '未设缴费日'}</span>
              {m.next_due_date && !off && <span className={cn(st === 'late' ? 'text-late' : st === 'soon' ? 'text-soon' : 'text-muted')}>{memberDueText(m, st)}</span>}
            </div>
            <div className="num mt-0.5 truncate text-[12px] text-faint">{paid}{last && ` · ${last}`}</div>
            {m.notes && <div className="mt-0.5 line-clamp-2 text-[12px] text-soft">{m.notes}</div>}
          </div>
        </div>
        <div className="mt-2.5 flex items-center gap-1 pl-12">
          <span className="min-w-0 flex-1 [&>button]:w-full [&>button]:justify-center">{primary}</span>
          {icons}
        </div>
      </div>
    </div>
  )
}


/** 空位：定好了车费、还没人上车。没有缴费日、不提醒、不计入应收 */
function VacantRow({ m, sub, base, h }: { m: ShareMember; sub: Subscription; base: string; h: MemberHandlers }) {
  const fill = (
    <Button size="sm" variant="secondary" icon={<UserRoundPlus className="size-3.5" />} onClick={() => h.onFill(m, sub)}>有人上车</Button>
  )
  const icons = (
    <>
      <Tip content="编辑空位">
        <Button variant="ghost" size="icon-sm" aria-label="编辑空位" onClick={() => h.onEdit(m, sub)}><Pencil className="size-3.5" /></Button>
      </Tip>
      <Menu
        items={[{ label: '删除空位', icon: <Trash2 />, danger: true, onSelect: () => h.onDelete(m) }]}
        trigger={<Button variant="ghost" size="icon-sm" aria-label="空位的更多操作"><Ellipsis className="size-4" /></Button>}
      />
    </>
  )
  const seat = (size: number) => (
    <span className="grid shrink-0 place-items-center rounded-full border border-dashed border-line-strong text-faint" style={{ width: size, height: size }}>
      <Armchair className="size-[45%]" />
    </span>
  )
  const label = (
    <div className="min-w-0">
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="truncate text-sm font-medium text-soft">{m.name}</span>
        <Badge tone="info">空位</Badge>
      </div>
      <div className="truncate text-[12px] text-faint">{m.notes || '还没人上车，不提醒、不算进应收'}</div>
    </div>
  )

  return (
    <div className="bg-[repeating-linear-gradient(135deg,transparent_0_10px,rgb(255_255_255/0.015)_10px_20px)]">
      <div className={cn('hidden items-center gap-3 px-5 py-2.5 md:grid', COLS)}>
        <div className="flex min-w-0 items-center gap-3">{seat(32)}{label}</div>
        <MemberAmount m={m} base={base} className="opacity-80" />
        <div className="text-[12.5px] text-faint">等人上车</div>
        <div className="hidden xl:block" />
        <div className="flex items-center justify-end gap-0.5">
          <span className="mr-1">{fill}</span>
          {icons}
        </div>
      </div>
      <div className="px-4 py-3 md:hidden">
        <div className="flex items-start gap-3">
          {seat(36)}
          <div className="min-w-0 flex-1">
            {label}
            <div className="num mt-1 text-[12.5px] font-semibold text-soft">
              {m.amount > 0 ? money(m.amount, m.currency) : '免费'}
              <span className="text-[11px] font-normal text-faint">{cycleSuffix(m.cycle, m.cycle_count)}</span>
            </div>
          </div>
        </div>
        <div className="mt-2.5 flex items-center gap-1 pl-12">
          <span className="min-w-0 flex-1 [&>button]:w-full [&>button]:justify-center">{fill}</span>
          {icons}
        </div>
      </div>
    </div>
  )
}
