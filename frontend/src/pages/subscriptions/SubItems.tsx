// 订阅的两种展示：列表行（桌面表格 / 手机紧凑行）和网格卡片
import { ChevronDown, ChevronUp, GripVertical, Pencil, RefreshCw } from 'lucide-react'
import type { DragEvent, MouseEvent, ReactNode } from 'react'
import type { Subscription } from '@/api/types'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { StatusBadge, Tip } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { daysText, shortDate, subStatus, type SubStatus } from '@/lib/format'
import { cycleProgress, subscribedAge } from './model'
import { Amount, Checkbox, IpChip, IpChips, Marks, originNode, RenewMode, SubMenu, type SubHandlers } from './parts'

export type ItemMode = 'normal' | 'select' | 'reorder'

export interface DragHandlers {
  onDragStart: (e: DragEvent) => void
  onDragOver: (e: DragEvent) => void
  onDrop: (e: DragEvent) => void
  onDragEnd: () => void
}

export interface ItemProps {
  sub: Subscription
  base: string
  catLabel?: string
  payLabel?: string
  bundleName?: string
  /** 按分类分组时不重复显示分类 */
  showCategory: boolean
  /** 按商家分组时不重复显示商家 */
  showVendor: boolean
  h: SubHandlers
  mode: ItemMode
  selected?: boolean
  onSelect?: (v: boolean) => void
  reorder?: { canUp: boolean; canDown: boolean; onMove: (dir: -1 | 1) => void; drag: DragHandlers; over: boolean; dragging: boolean }
}

const dayTone: Record<SubStatus, string> = {
  late: 'text-late', soon: 'text-soon', ok: 'text-muted', paused: 'text-faint', lifetime: 'text-info', none: 'text-faint',
}

function dueText(s: Subscription, st: SubStatus) {
  if (st === 'lifetime') return '永久有效'
  if (st === 'paused') return '已停用'
  if (st === 'none') return '未设日期'
  return daysText(s.next_renewal_date)
}

/** 点行空白处：多选时切换选中，否则打开编辑；点到按钮/链接不处理 */
function rowClick(p: ItemProps) {
  return (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('button,a,input,select,textarea,[role="menuitem"]')) return
    if (p.mode === 'select') p.onSelect?.(!p.selected)
    else if (p.mode === 'normal') p.h.onEdit(p.sub)
  }
}

function MoveButtons({ r, name, vertical }: { r: NonNullable<ItemProps['reorder']>; name: string; vertical?: boolean }) {
  return (
    <div className={cn('flex shrink-0 items-center gap-0.5', vertical && 'flex-col')}>
      <Button variant="ghost" size="icon-sm" disabled={!r.canUp} aria-label={`上移 ${name}`} onClick={() => r.onMove(-1)}><ChevronUp className="size-4" /></Button>
      <Button variant="ghost" size="icon-sm" disabled={!r.canDown} aria-label={`下移 ${name}`} onClick={() => r.onMove(1)}><ChevronDown className="size-4" /></Button>
    </div>
  )
}

function Lead({ p, className }: { p: ItemProps; className?: string }) {
  if (p.mode === 'select') {
    return <div className={cn('flex items-center', className)}><Checkbox checked={!!p.selected} onChange={(v) => p.onSelect?.(v)} label={`选择「${p.sub.name}」`} /></div>
  }
  if (p.mode === 'reorder') {
    return (
      <div className={cn('hidden cursor-grab items-center text-faint active:cursor-grabbing md:flex', className)} aria-hidden>
        <GripVertical className="size-4" />
      </div>
    )
  }
  return null
}

// 列表列宽：md 不含分类列；xl 加上分类/付款列。有前置列（复选框/拖动柄）时多一列。
const COLS = {
  plain: 'md:grid-cols-[minmax(0,1fr)_120px_136px_84px_92px] xl:grid-cols-[minmax(0,1fr)_minmax(0,0.55fr)_124px_140px_84px_92px]',
  lead: 'md:grid-cols-[20px_minmax(0,1fr)_120px_136px_84px_92px] xl:grid-cols-[20px_minmax(0,1fr)_minmax(0,0.55fr)_124px_140px_84px_92px]',
}

export function ListHeader({ lead, showCategory }: { lead: boolean; showCategory: boolean }) {
  return (
    <div className={cn('hidden items-center gap-4 border-b border-line px-4 py-2 text-[12px] text-faint md:grid', lead ? COLS.lead : COLS.plain)}>
      {lead && <span />}
      <span>服务</span>
      <span className="hidden xl:block">{showCategory ? '分类 / 付款' : '付款方式'}</span>
      <span className="text-right">金额</span>
      <span>下次续费</span>
      <span>状态</span>
      <span className="text-right">操作</span>
    </div>
  )
}

function MetaLine({ parts, className }: { parts: ({ t?: ReactNode; soft?: boolean } | null)[]; className?: string }) {
  const list = parts.filter((x): x is { t: NonNullable<ReactNode>; soft?: boolean } => !!x && !!x.t)
  if (!list.length) return null
  return (
    <div className={cn('mt-0.5 truncate text-[12px] text-muted', className)}>
      {list.map((x, i) => (
        <span key={i}>{i > 0 && <span className="mx-1 text-faint">·</span>}<span className={x.soft ? 'text-soft' : undefined}>{x.t}</span></span>
      ))}
    </div>
  )
}

export function SubRow(p: ItemProps) {
  const { sub: s, h, mode, reorder: r } = p
  const st = subStatus(s)
  const origin = originNode(s, p.showVendor)
  const lead = mode !== 'normal'
  const actions: ReactNode = mode === 'reorder' && r ? <MoveButtons r={r} name={s.name} /> : mode === 'normal' ? (
    <>
      {s.billing_type === 'recurring' && (
        <Tip content="标记已续费">
          <Button variant={st === 'late' ? 'danger' : 'ghost'} size="icon-sm" aria-label={`续费 ${s.name}`} onClick={() => h.onRenew(s)}
            className={cn(st !== 'late' && 'opacity-70 group-hover:opacity-100')}>
            <RefreshCw className="size-3.5" />
          </Button>
        </Tip>
      )}
      <Tip content="编辑">
        <Button variant="ghost" size="icon-sm" aria-label={`编辑 ${s.name}`} onClick={() => h.onEdit(s)} className="opacity-70 group-hover:opacity-100">
          <Pencil className="size-3.5" />
        </Button>
      </Tip>
      <SubMenu sub={s} h={h} />
    </>
  ) : null

  return (
    <div
      onClick={rowClick(p)}
      draggable={mode === 'reorder'}
      {...(mode === 'reorder' && r ? r.drag : {})}
      className={cn(
        'group relative transition-colors',
        mode !== 'reorder' && 'cursor-pointer',
        p.selected ? 'bg-accent-soft/60 hover:bg-accent-soft' : mode !== 'reorder' && 'hover:bg-surface-2/70',
        r?.over && 'bg-accent-soft ring-1 ring-accent/60 ring-inset',
        r?.dragging && 'opacity-40',
        !s.is_active && s.billing_type === 'recurring' && 'text-muted',
      )}
    >
      {/* 状态色条：已过期 / 即将续费 */}
      {(st === 'late' || st === 'soon') && <span className={cn('absolute inset-y-2 left-0 w-[3px] rounded-r', st === 'late' ? 'bg-late' : 'bg-soon')} aria-hidden />}

      {/* 桌面：表格行 */}
      <div className={cn('hidden items-center gap-4 px-4 py-2.5 md:grid', lead ? COLS.lead : COLS.plain)}>
        {lead && <Lead p={p} />}
        <div className="flex min-w-0 items-center gap-3">
          <SubIcon icon={s.icon} name={s.name} size={36} className={cn(!s.is_active && 'opacity-50 grayscale')} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className={cn('truncate text-sm font-medium', s.is_active ? 'text-fg' : 'text-muted')}>{s.name}</span>
              <Marks sub={s} bundleName={p.bundleName} />
            </div>
            <MetaLine parts={[p.showCategory ? { t: p.catLabel } : null, { t: origin }, { t: s.plan }, { t: s.remark, soft: true }]} className={p.showCategory ? 'xl:hidden' : undefined} />
            {p.showCategory && <MetaLine parts={[{ t: origin }, { t: s.plan }, { t: s.remark, soft: true }]} className="hidden xl:block" />}
            <IpChips sub={s} className="mt-1" />
          </div>
        </div>
        <div className="hidden min-w-0 text-[12.5px] xl:block">
          {p.showCategory && <div className="truncate text-soft">{p.catLabel || <span className="text-faint">未分类</span>}</div>}
          <div className={cn('truncate', p.showCategory ? 'text-[12px] text-faint' : 'text-soft')}>{p.payLabel || (p.showCategory ? '' : <span className="text-faint">—</span>)}</div>
        </div>
        <Amount sub={s} base={p.base} />
        <div className="min-w-0">
          <div className="num text-[13px] text-fg">{s.billing_type === 'recurring' ? shortDate(s.next_renewal_date) : '—'}</div>
          <div className="flex items-center gap-1.5 text-[11.5px]">
            <span className={dayTone[st]}>{dueText(s, st)}</span>
            {st !== 'paused' && st !== 'lifetime' && <><span className="text-line-strong">·</span><RenewMode sub={s} /></>}
          </div>
        </div>
        <div><StatusBadge status={st} /></div>
        <div className="flex items-center justify-end gap-0.5">{actions}</div>
      </div>

      {/* 手机：紧凑行 */}
      <div className="flex items-center gap-2.5 px-3 py-3 md:hidden">
        {mode === 'select' && <Lead p={p} />}
        <SubIcon icon={s.icon} name={s.name} size={40} className={cn(!s.is_active && 'opacity-50 grayscale')} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1">
            <span className={cn('truncate text-[14px] font-medium', s.is_active ? 'text-fg' : 'text-muted')}>{s.name}</span>
            <Marks sub={s} compact />
          </div>
          <MetaLine parts={[p.showCategory ? { t: p.catLabel } : null, { t: origin }, { t: s.plan }]} className="mt-0" />
          {s.remark && <div className="truncate text-[12px] text-soft">{s.remark}</div>}
          {(s.ipv4 || s.ipv6) && (
            <div className="mt-1 flex min-w-0 gap-1">
              {s.ipv4 ? <IpChip label="v4" ip={s.ipv4} /> : s.ipv6 ? <IpChip label="v6" ip={s.ipv6} /> : null}
            </div>
          )}
        </div>
        <div className="shrink-0 text-right">
          <Amount sub={s} base={p.base} />
          <div className={cn('text-[12px] whitespace-nowrap', dayTone[st])}>
            {dueText(s, st)}
            {s.billing_type === 'recurring' && !s.auto_renew && s.is_active && <span className="text-soon/80"> · 手动</span>}
          </div>
        </div>
        {mode === 'normal' && <SubMenu sub={s} h={h} className="-mr-1" />}
        {mode === 'reorder' && r && <MoveButtons r={r} name={s.name} vertical />}
      </div>
    </div>
  )
}

export function SubCard(p: ItemProps) {
  const { sub: s, h, mode, reorder: r } = p
  const st = subStatus(s)
  const pct = cycleProgress(s)
  const origin = originNode(s, p.showVendor)
  const facts: { k: string; v: ReactNode }[] = []
  if (p.showCategory && p.catLabel) facts.push({ k: '分类', v: p.catLabel })
  if (p.payLabel) facts.push({ k: '付款', v: p.payLabel })
  if (s.subscribed_on) {
    const age = subscribedAge(s.subscribed_on)
    facts.push({ k: '订阅于', v: <span className="num">{shortDate(s.subscribed_on)}{age && <span className="text-faint"> · {age}</span>}</span> })
  }
  if (s.billing_type === 'recurring') facts.push({ k: '续费方式', v: s.auto_renew ? '自动续费' : <span className="text-soon">手动续费</span> })
  if (p.bundleName) facts.push({ k: '组合', v: p.bundleName })
  if (s.family_members?.length) facts.push({ k: '家庭成员', v: s.family_members.join('、') })
  if (s.card_last4) facts.push({ k: '付款卡', v: <span className="num">•••• {s.card_last4}{s.card_expiry ? ` · ${s.card_expiry}` : ''}</span> })

  return (
    <div
      onClick={rowClick(p)}
      draggable={mode === 'reorder'}
      {...(mode === 'reorder' && r ? r.drag : {})}
      className={cn(
        'group relative flex flex-col gap-3 overflow-hidden rounded-[var(--radius-card)] border bg-surface p-4 shadow-[var(--shadow-card)] transition-[border-color,background-color,transform] duration-200',
        mode === 'normal' && 'cursor-pointer hover:-translate-y-0.5 hover:border-line-strong',
        mode === 'select' && 'cursor-pointer',
        st === 'late' && 'bg-[linear-gradient(180deg,var(--color-late-soft),transparent_55%)]',
        p.selected || r?.over ? 'border-accent ring-2 ring-accent/30' : st === 'late' ? 'border-late/40' : st === 'soon' ? 'border-soon/30' : 'border-line',
        r?.dragging && 'opacity-40',
        mode === 'reorder' && 'cursor-grab active:cursor-grabbing',
      )}
    >
      <div className="flex items-start gap-3">
        {mode === 'select' && <div className="pt-0.5"><Checkbox checked={!!p.selected} onChange={(v) => p.onSelect?.(v)} label={`选择「${s.name}」`} /></div>}
        <SubIcon icon={s.icon} name={s.name} size={44} className={cn(!s.is_active && 'opacity-50 grayscale')} />
        <div className="min-w-0 flex-1">
          <div className={cn('truncate text-[15px] font-semibold', s.is_active ? 'text-fg' : 'text-muted')}>{s.name}</div>
          <div className="flex min-w-0 items-center gap-1.5">
            <MetaLine parts={[{ t: origin }, { t: s.plan }]} className="mt-0 min-w-0 text-[12.5px]" />
            <Marks sub={s} compact />
          </div>
        </div>
        <StatusBadge status={st} />
      </div>

      {s.remark && <p className="rounded-lg bg-surface-2 px-2.5 py-1.5 text-[12.5px] leading-snug break-words text-soft">{s.remark}</p>}

      <div className="flex items-end justify-between gap-3">
        <Amount sub={s} base={p.base} size="lg" align="left" />
      </div>

      {s.billing_type === 'recurring' && s.next_renewal_date && (
        <div>
          <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
            <span className={cn('font-medium', dayTone[st])}>{dueText(s, st)}</span>
            <span className="num text-faint">下次 {shortDate(s.next_renewal_date)}</span>
          </div>
          {pct !== null && (
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3" role="meter" aria-label="本周期已过去" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct * 100)}>
              <div className={cn('h-full rounded-full', st === 'late' ? 'bg-late' : st === 'soon' ? 'bg-soon' : 'bg-accent')} style={{ width: `${Math.max(3, pct * 100)}%` }} />
            </div>
          )}
        </div>
      )}

      {(facts.length > 0 || s.ipv4 || s.ipv6) && (
        <dl className="space-y-1 text-[12.5px]">
          {s.ipv4 && <div className="flex items-center justify-between gap-3"><dt className="shrink-0 text-faint">IPv4</dt><dd className="min-w-0"><IpChip label="v4" ip={s.ipv4} /></dd></div>}
          {s.ipv6 && <div className="flex items-center justify-between gap-3"><dt className="shrink-0 text-faint">IPv6</dt><dd className="min-w-0"><IpChip label="v6" ip={s.ipv6} /></dd></div>}
          {facts.map((f) => (
            <div key={f.k} className="flex justify-between gap-3">
              <dt className="shrink-0 text-faint">{f.k}</dt>
              <dd className="min-w-0 truncate text-right text-soft">{f.v}</dd>
            </div>
          ))}
        </dl>
      )}

      {mode === 'normal' && (
        <div className="mt-auto flex items-center gap-2 border-t border-line pt-3">
          {s.billing_type === 'recurring' && (
            <Button size="sm" variant={st === 'late' ? 'danger' : 'secondary'} icon={<RefreshCw className="size-3.5" />} className="flex-1 justify-center" onClick={() => h.onRenew(s)}>续费</Button>
          )}
          <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} className="flex-1 justify-center" onClick={() => h.onEdit(s)}>编辑</Button>
          <SubMenu sub={s} h={h} />
        </div>
      )}
      {mode === 'reorder' && r && (
        <div className="mt-auto flex items-center justify-between border-t border-line pt-2 text-[12px] text-faint">
          <span className="flex items-center gap-1"><GripVertical className="size-3.5" />拖动或用按钮调整</span>
          <div className="flex gap-0.5"><MoveButtons r={r} name={s.name} /></div>
        </div>
      )}
    </div>
  )
}
