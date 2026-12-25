// 一个母号一张卡：母号续费 + 订阅时间 + 收支 + 车友列表（桌面表格 / 手机卡片）
import { useMutation } from '@tanstack/react-query'
import {
  Armchair, CalendarHeart, CalendarPlus, Ellipsis, HandCoins, History, MessageSquareText, Pencil, Trash2, UserCheck, UserMinus, UserPlus, UserRoundPlus,
} from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { useInvalidateSubscriptionData } from '@/api/hooks'
import type { ShareMember, Subscription } from '@/api/types'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { Badge, Menu, Tip, type MenuItem } from '@/components/ui/misc'
import { todayYMD } from '@/lib/billing'
import { cn } from '@/lib/cn'
import { cycleSuffix, daysText, money, shortDate, subStatus, type SubStatus } from '@/lib/format'
import { fullDate, memberStatus, round2, sinceText, type Fleet, type MemberStatus } from './model'
import { copyDun } from './hooks'
import { MemberContact, MemberName } from './MemberLinks'
import { Seats } from './Seats'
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
  late: 'text-late', soon: 'text-soon', ok: 'text-muted', paused: 'text-faint', lifetime: 'text-info', collect: 'text-ok', none: 'text-faint',
}

// 车友表格列：md 不含「已收」列（并到名字下面），xl 单独一列
const COLS = 'md:grid-cols-[minmax(0,1fr)_100px_172px_240px] xl:grid-cols-[minmax(0,1fr)_100px_172px_128px_240px]'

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

  const full = fleet.net + fleet.potential
  return (
    <section
      id={`fleet-${sub.id}`}
      className={cn('scroll-mt-24 border-t-[3px] border-fg pt-5 transition-colors duration-700', highlight && 'bg-accent-soft')}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        <div className="flex min-w-0 items-center gap-3.5">
          <SubIcon icon={sub.icon} name={sub.name} size={46} className={cn(!sub.is_active && 'opacity-50 grayscale')} />
          <div className="min-w-0">
            <h2 className={cn('text-[26px] leading-tight font-bold', sub.is_active ? 'text-fg' : 'text-muted')}>{sub.name}</h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[15px] text-muted">
              {sub.plan && <span>{sub.plan}</span>}
              {sub.remark && <span>{sub.remark}</span>}
              <span>{fleet.active.length} 人在车{fleet.vacant.length > 0 && `，空 ${fleet.vacant.length} 个`}</span>
              {!sub.is_active && <Badge tone="muted">母号已停用，不发车费提醒</Badge>}
            </div>
          </div>
        </div>
        {recurring && (
          <div className="flex w-full items-center justify-between gap-4 sm:w-auto">
            <div className="sm:text-right">
              <div className="text-[14px] text-muted">下次付母号</div>
              <div className="flex items-baseline gap-2">
                <span className={cn('num text-[26px] leading-tight font-semibold', st === 'late' ? 'text-late' : 'text-fg')}>{sub.next_renewal_date ? shortDate(sub.next_renewal_date) : '未设'}</span>
                {sub.next_renewal_date && st !== 'paused' && <span className={cn('text-[14px]', subDayTone[st])}>{daysText(sub.next_renewal_date)}</span>}
              </div>
            </div>
            <Button variant={st === 'late' ? 'danger' : 'secondary'} onClick={() => onRenew(sub)}>标记已付</Button>
          </div>
        )}
      </div>

      <div className="mt-6 grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div>
          <Seats members={members} onSeat={(m, status) => (status === 'vacant' ? h.onFill(m, sub) : h.onPay(m, sub))} />
          <p className="mt-3 text-[14px] text-muted">点座位标记已收{fleet.vacant.length > 0 && '，点空位填新车友'}</p>
        </div>
        <dl className="space-y-1.5 text-[15px] lg:border-l lg:border-line lg:pl-8">
          <Money label="每月收车费" value={money(fleet.income, base)} />
          {(sub.billing_type !== 'collect' || fleet.cost > 0) && <Money
            label={fleet.shared.length ? '每月付' : '每月付母号'}
            value={fleet.cost > 0 ? `−${money(fleet.cost, base)}` : '—'}
            note={fleet.shared.length ? `含 ${fleet.shared.map((s) => s.name).join('、')}` : showBase ? `${money(sub.amount, sub.currency)}${cycleSuffix(sub.cycle, sub.cycle_count)}` : undefined}
          />}
          <div className="flex items-baseline justify-between border-t border-line pt-1.5">
            <dt className="font-medium text-fg">{fleet.net >= 0 ? '剩下' : '自己出'}</dt>
            <dd className={cn('num text-[30px] leading-tight font-semibold', fleet.net >= 0 ? 'text-ok' : 'text-fg')}>{money(Math.abs(fleet.net), base)}</dd>
          </div>
          {fleet.potential > 0 && <p className="text-[14px] text-muted">空位坐满后{full >= 0 ? '剩' : '自己出'} <span className="num text-[16px] text-fg">{money(Math.abs(round2(full)), base)}</span></p>}
          <SubscribedOn sub={sub} today={today} />
        </dl>
      </div>

      {/* 名单：联系方式、缴费日、收款记录 */}
      <div className="mt-5 divide-y divide-line border-y border-line">
        {members.map((m) => (m.vacant && m.is_active
          ? <VacantRow key={m.id} m={m} sub={sub} base={base} h={h} />
          : <MemberRow key={m.id} m={m} sub={sub} base={base} today={today} h={h} />))}
      </div>
      <div className="flex flex-wrap items-center gap-1 pt-2.5">
        <Button variant="ghost" size="sm" className="-ml-3" icon={<UserPlus className="size-4" />} onClick={() => onAdd(sub)}>添加车友</Button>
        <Button variant="ghost" size="sm" icon={<Armchair className="size-4" />} onClick={() => onAddVacant(sub)}>添加空位</Button>
        <Link to={`/subscriptions?edit=${sub.id}`} className="ml-auto text-[14px] text-muted hover:text-fg">{sub.billing_type === 'collect' ? '编辑项目' : '编辑母号'}</Link>
      </div>
    </section>
  )
}

function Money({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="num text-right text-[19px] text-fg">{value}{note && <span className="block text-right text-[14px] text-muted">{note}</span>}</dd>
    </div>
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
      <button type="button" onClick={start} className="mt-1.5 inline-flex items-center gap-1 rounded-md text-[13px] text-accent-strong hover:underline">
        <CalendarPlus className="size-3.5" />填写订阅时间
      </button>
    )
  }
  const since = sinceText(sub.subscribed_on, today)
  return (
    <div className="group/so mt-1.5 flex min-w-0 items-center gap-1.5 text-[13px] text-soft">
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
    <Button size="sm" variant={urgent ? 'primary' : 'secondary'} icon={<HandCoins className="size-3.5" />} onClick={() => h.onPay(m, sub)}>标记已收</Button>
  )
  const icons = (
    <>
      {!off && (
        <Tip content="复制催款话术">
          <Button variant="ghost" size="icon-sm" aria-label={`复制发给 ${m.name} 的催款话术`} onClick={() => { void copyDun(m, sub) }}><MessageSquareText className="size-3.5" /></Button>
        </Tip>
      )}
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
    <div className={cn('relative', off && 'text-faint')}>

      {/* 桌面：表格行 */}
      <div className={cn('hidden items-center gap-3 py-3 md:grid', COLS)}>
        <div className={cn('flex min-w-0 items-center gap-3', off && 'opacity-60')}>
          <MemberAvatar name={m.name} off={off} />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1.5">
              <MemberName m={m} className={cn('truncate text-sm font-medium', off ? 'text-muted' : 'text-fg')} />
              {m.notes && <Tip content={<span className="whitespace-pre-wrap">{m.notes}</span>}><span className="shrink-0 cursor-default rounded border border-line px-1 text-[11.5px] leading-4 text-faint">备注</span></Tip>}
            </div>
            <MemberContact contact={m.contact} className="text-[13px] break-words text-muted" />
            <div className="num truncate text-[12.5px] text-faint xl:hidden">{paid}{last && ` · ${last}`}</div>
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
              <div className="num truncate text-[14px] text-fg">{money(m.total_paid_in_base, base)}<span className="ml-1 text-[12.5px] text-faint">{m.payment_count} 笔</span></div>
              <div className="num truncate text-[12.5px] text-faint">{last || '—'}</div>
            </>
          ) : <div className="text-[13px] text-faint">还没收过</div>}
        </div>
        <div className="flex items-center justify-end gap-0.5">
          <span className="mr-1">{primary}</span>
          {icons}
        </div>
      </div>

      {/* 手机：卡片 */}
      <div className="py-3 md:hidden">
        <div className={cn('flex items-start gap-3', off && 'opacity-60')}>
          <MemberAvatar name={m.name} off={off} size={36} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <MemberName m={m} className={cn('truncate text-[14px] font-medium', off ? 'text-muted' : 'text-fg')} />
              <MemberBadge status={st} />
            </div>
            <MemberContact contact={m.contact} className="text-[13px] break-words text-muted" />
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[13px]">
              <span className="num font-semibold text-fg">
                {m.amount > 0 ? money(m.amount, m.currency) : <span className="text-ok">免费</span>}
                <span className="text-[12px] font-normal text-faint">{cycleSuffix(m.cycle, m.cycle_count)}</span>
              </span>
              <span className="text-line-strong">·</span>
              <span className="num text-soft">{m.next_due_date ? shortDate(m.next_due_date) : '未设缴费日'}</span>
              {m.next_due_date && !off && <span className={cn(st === 'late' ? 'text-late' : st === 'soon' ? 'text-soon' : 'text-muted')}>{memberDueText(m, st)}</span>}
            </div>
            <div className="num mt-0.5 truncate text-[13px] text-faint">{paid}{last && ` · ${last}`}</div>
            {m.notes && <div className="mt-0.5 line-clamp-2 text-[13px] text-soft">{m.notes}</div>}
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
      <div className="truncate text-[13px] text-faint">{m.notes || '还没人上车，不提醒、不算进应收'}</div>
    </div>
  )

  return (
    <div className="text-muted">
      <div className={cn('hidden items-center gap-3 py-3 md:grid', COLS)}>
        <div className="flex min-w-0 items-center gap-3">{seat(32)}{label}</div>
        <MemberAmount m={m} base={base} className="opacity-80" />
        <div className="text-[13px] text-faint">等人上车</div>
        <div className="hidden xl:block" />
        <div className="flex items-center justify-end gap-0.5">
          <span className="mr-1">{fill}</span>
          {icons}
        </div>
      </div>
      <div className="py-3 md:hidden">
        <div className="flex items-start gap-3">
          {seat(36)}
          <div className="min-w-0 flex-1">
            {label}
            <div className="num mt-1 text-[13px] font-semibold text-soft">
              {m.amount > 0 ? money(m.amount, m.currency) : '免费'}
              <span className="text-[12px] font-normal text-faint">{cycleSuffix(m.cycle, m.cycle_count)}</span>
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
