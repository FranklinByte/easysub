// 列表行和卡片共用的小部件
import {
  CalendarX2, CarFront, Copy, CopyPlus, Ellipsis, ExternalLink, Hourglass, Package, Pause, Pencil, Play, RefreshCw, StickyNote, Trash2, Users,
} from 'lucide-react'
import type { MouseEvent, ReactNode } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import type { Subscription } from '@/api/types'
import { CountryTag } from '@/components/CountryTag'
import { Button } from '@/components/ui/Button'
import { Menu, Tip, type MenuItem } from '@/components/ui/misc'
import { daysFromToday } from '@/lib/billing'
import { cn } from '@/lib/cn'
import { cycleSuffix, money, shortDate } from '@/lib/format'

export interface SubHandlers {
  onEdit: (s: Subscription) => void
  onRenew: (s: Subscription) => void
  onDuplicate: (s: Subscription) => void
  onToggleActive: (s: Subscription) => void
  onDelete: (s: Subscription) => void
  /** 去车队页管理这个订阅的车友 */
  onCarpool: (s: Subscription) => void
}

/** 车队页里这个订阅的位置 */
export const carpoolHref = (s: Pick<Subscription, 'id'>) => `/carpool?sub=${s.id}`

export async function copyText(text: string, label = '已复制') {
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text)
    else {
      // 非 HTTPS 部署时 clipboard API 不可用，退回旧办法
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
    }
    toast.success(`${label}：${text}`)
  } catch {
    toast.error('复制失败，请手动选择复制')
  }
}

const stop = (e: MouseEvent) => e.stopPropagation()

export function IpChip({ label, ip, className }: { label: string; ip: string; className?: string }) {
  return (
    <Tip content="点击复制">
      <button
        type="button"
        onClick={(e) => { stop(e); copyText(ip, `已复制 ${label}`) }}
        className={cn(
          'group/ip inline-flex h-[22px] max-w-full min-w-0 items-center gap-1 rounded-md border border-line bg-surface-2 px-1.5 text-[12.5px] text-soft transition-colors hover:border-accent/50 hover:text-fg',
          className,
        )}
      >
        <span className="shrink-0 text-[11px] font-semibold tracking-wide text-faint">{label}</span>
        <span className="truncate font-mono">{ip}</span>
        <Copy className="size-3 shrink-0 text-faint opacity-0 transition-opacity group-hover/ip:opacity-100" />
      </button>
    </Tip>
  )
}

export function IpChips({ sub, className }: { sub: Subscription; className?: string }) {
  if (!sub.ipv4 && !sub.ipv6) return null
  return (
    <div className={cn('flex min-w-0 flex-wrap gap-1', className)}>
      {sub.ipv4 && <IpChip label="v4" ip={sub.ipv4} />}
      {sub.ipv6 && <IpChip label="v6" ip={sub.ipv6} className="max-w-[16rem]" />}
    </div>
  )
}

/** 商家 + 国家/地区（代码小标签），都没填时返回 null。groupedByVendor 时不重复显示商家 */
export function originNode(sub: Subscription, showVendor = true): ReactNode {
  const vendor = showVendor ? sub.vendor?.trim() : ''
  if (!vendor && !sub.country?.trim()) return null
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-1">
      {vendor && <span className="truncate">{vendor}</span>}
      <CountryTag value={sub.country?.trim()} compact className="shrink-0" />
    </span>
  )
}

/** 车友数标记，点击去车队页 */
export function CarpoolBadge({ sub }: { sub: Subscription }) {
  const n = sub.member_count ?? 0
  const seats = sub.vacant_count ?? 0
  if (n <= 0 && seats <= 0) return null
  return (
    <Tip content={seats ? `${n} 位车友在车，${seats} 个空位，点击去车队管理` : '在车的车友，点击去车队管理'}>
      <Link
        to={carpoolHref(sub)}
        onClick={stop}
        aria-label={`${n} 位车友${seats ? `、${seats} 个空位` : ''}，去车队管理`}
        className="inline-flex h-5 shrink-0 items-center gap-0.5 rounded-md bg-accent-soft px-1 text-[12px] whitespace-nowrap text-accent-strong transition-colors hover:bg-accent/20"
      >
        <CarFront className="size-3" />车友 {n}{seats > 0 && <span className="text-info">+{seats} 空</span>}
      </Link>
    </Tip>
  )
}

/** 名称旁的小标记：车友、家庭成员、备注、组合、试用/取消截止 */
export function Marks({ sub, bundleName, compact }: { sub: Subscription; bundleName?: string; compact?: boolean }) {
  const marks: ReactNode[] = []
  if ((sub.member_count ?? 0) > 0 || (sub.vacant_count ?? 0) > 0) marks.push(<CarpoolBadge key="car" sub={sub} />)
  const fam = sub.family_members || []
  if (fam.length) {
    marks.push(
      <Tip key="fam" content={<div><div className="mb-0.5 text-muted">家庭成员</div>{fam.join('、')}</div>}>
        <span className="inline-flex h-5 cursor-default items-center gap-0.5 rounded-md bg-info-soft px-1 text-[12px] text-info" onClick={stop}>
          <Users className="size-3" />{fam.length}
        </span>
      </Tip>,
    )
  }
  if (sub.notes) {
    marks.push(
      <Tip key="notes" content={<div className="max-h-48 overflow-hidden whitespace-pre-wrap">{sub.notes.length > 300 ? `${sub.notes.slice(0, 300)}…` : sub.notes}</div>}>
        <span className="inline-flex h-5 cursor-default items-center rounded-md bg-surface-3 px-1 text-muted" aria-label="有备注" onClick={stop}>
          <StickyNote className="size-3" />
        </span>
      </Tip>,
    )
  }
  if (bundleName && !compact) {
    marks.push(
      <Tip key="bundle" content={`组合：${bundleName}`}>
        <span className="inline-flex h-5 max-w-28 cursor-default items-center gap-0.5 rounded-md border border-line px-1 text-[12px] text-muted" onClick={stop}>
          <Package className="size-3 shrink-0" /><span className="truncate">{bundleName}</span>
        </span>
      </Tip>,
    )
  }
  const trial = daysFromToday(sub.trial_end)
  if (sub.trial_end && trial !== null && trial >= 0) {
    marks.push(
      <Tip key="trial" content={`试用到 ${shortDate(sub.trial_end)}`}>
        <span className={cn('inline-flex h-5 cursor-default items-center gap-0.5 rounded-md px-1 text-[12px]', trial <= 7 ? 'bg-soon-soft text-soon' : 'bg-surface-3 text-muted')} onClick={stop}>
          <Hourglass className="size-3" />试用
        </span>
      </Tip>,
    )
  }
  const cancel = daysFromToday(sub.cancel_by)
  if (sub.cancel_by && cancel !== null && cancel >= 0 && cancel <= 30) {
    marks.push(
      <Tip key="cancel" content={`${shortDate(sub.cancel_by)} 前取消`}>
        <span className={cn('inline-flex h-5 cursor-default items-center gap-0.5 rounded-md px-1 text-[12px]', cancel <= 7 ? 'bg-late-soft text-late' : 'bg-soon-soft text-soon')} onClick={stop}>
          <CalendarX2 className="size-3" />待取消
        </span>
      </Tip>,
    )
  }
  if (!marks.length) return null
  return <span className="inline-flex shrink-0 items-center gap-1">{marks}</span>
}

export function Amount({ sub, base, size = 'md', align = 'right' }: { sub: Subscription; base: string; size?: 'md' | 'lg'; align?: 'left' | 'right' }) {
  const showBase = sub.currency !== base && sub.amount_in_base != null && sub.amount > 0
  return (
    <div className={cn('min-w-0', align === 'right' ? 'text-right' : 'text-left')}>
      <div className={cn('num font-semibold whitespace-nowrap text-fg', size === 'lg' ? 'text-[30px] leading-tight' : 'text-[18px] leading-tight')}>
        {sub.billing_type === 'collect' ? <span className="font-normal text-faint">—</span> : sub.amount > 0 ? money(sub.amount, sub.currency) : <span className="text-ok">免费</span>}
        {sub.billing_type !== 'collect' && (
          <span className={cn('font-normal text-faint', size === 'lg' ? 'ml-1 text-[14px]' : 'text-[12px]')}>
            {sub.billing_type === 'one_time' ? ' 买断' : cycleSuffix(sub.cycle, sub.cycle_count)}
          </span>
        )}
      </div>
      {showBase && <div className="num text-[12px] whitespace-nowrap text-faint">≈ {money(sub.amount_in_base, base)}</div>}
    </div>
  )
}

export function subMenuItems(sub: Subscription, h: SubHandlers): (MenuItem | 'sep')[] {
  const items: (MenuItem | 'sep')[] = [
    { label: '编辑', icon: <Pencil />, onSelect: () => h.onEdit(sub) },
  ]
  if (sub.billing_type === 'recurring') items.push({ label: '标记已付', icon: <RefreshCw />, onSelect: () => h.onRenew(sub) })
  items.push({ label: (sub.member_count ?? 0) > 0 ? '管理车友' : '添加车友', icon: <CarFront />, onSelect: () => h.onCarpool(sub) })
  items.push(
    { label: '复制一份', icon: <CopyPlus />, onSelect: () => h.onDuplicate(sub) },
    { label: sub.is_active ? '停用' : '恢复启用', icon: sub.is_active ? <Pause /> : <Play />, onSelect: () => h.onToggleActive(sub) },
  )
  if (sub.url) items.push({ label: '打开官网', icon: <ExternalLink />, onSelect: () => window.open(sub.url!, '_blank', 'noopener,noreferrer') })
  if (sub.ipv4) items.push({ label: '复制 IPv4', icon: <Copy />, onSelect: () => copyText(sub.ipv4!, '已复制 IPv4') })
  items.push('sep', { label: '删除', icon: <Trash2 />, danger: true, onSelect: () => h.onDelete(sub) })
  return items
}

export function SubMenu({ sub, h, className }: { sub: Subscription; h: SubHandlers; className?: string }) {
  return (
    <Menu
      items={subMenuItems(sub, h)}
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`${sub.name} 的更多操作`} className={className} onClick={stop}>
          <Ellipsis className="size-4" />
        </Button>
      }
    />
  )
}

/** 续费方式的小标签 */
export function RenewMode({ sub }: { sub: Subscription }) {
  if (sub.billing_type !== 'recurring') return null
  return sub.auto_renew
    ? <span className="text-muted">自动扣款</span>
    : <span className="text-fg">手动续费</span>
}

export function Checkbox({ checked, onChange, label, indeterminate }: { checked: boolean; onChange: (v: boolean) => void; label: string; indeterminate?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? 'mixed' : checked}
      aria-label={label}
      onClick={(e) => { stop(e); onChange(!checked) }}
      className={cn(
        'grid size-[18px] shrink-0 place-items-center rounded-[5px] border transition-colors',
        checked || indeterminate ? 'border-accent bg-accent text-on-accent' : 'border-line-strong bg-surface-2 hover:border-muted',
      )}
    >
      {indeterminate ? <span className="h-0.5 w-2 rounded bg-current" /> : checked ? (
        <svg viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="m3.5 8.5 3 3 6-7" /></svg>
      ) : null}
    </button>
  )
}

