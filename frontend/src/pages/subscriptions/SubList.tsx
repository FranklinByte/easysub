// 订阅列表主体：列表 / 网格两种视图，可按分类或商家分组；排序模式下支持拖动和上下移动
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import type { Bundle, Category, PaymentMethod, Subscription } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { cn } from '@/lib/cn'
import { displayName, money } from '@/lib/format'
import { NONE_KEY, type Group, type ViewMode } from './model'
import { Checkbox, type SubHandlers } from './parts'
import { ListHeader, SubCard, SubRow, type DragHandlers, type ItemMode, type ItemProps } from './SubItems'

export interface SubListProps {
  items: Subscription[]
  groups: Group[] | null
  /** groups 是按什么分的（决定行里还显示不显示分类 / 商家） */
  groupBy: 'category' | 'vendor' | null
  view: ViewMode
  mode: ItemMode
  base: string
  categories: Category[]
  payments: PaymentMethod[]
  bundles: Bundle[]
  h: SubHandlers
  selected: Set<number>
  onSelect: (ids: number[], v: boolean) => void
  onMoveSub: (groupKey: string, id: number, dir: -1 | 1) => void
  onDropSub: (groupKey: string, fromId: number, toId: number) => void
  onMoveGroup: (groupKey: string, dir: -1 | 1) => void
  footer?: ReactNode
}

export function SubList(p: SubListProps) {
  const [drag, setDrag] = useState<{ group: string; id: number } | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const catMap = useMemo(() => new Map(p.categories.map((c) => [c.id, c])), [p.categories])
  const payMap = useMemo(() => new Map(p.payments.map((x) => [x.id, x])), [p.payments])
  const bundleMap = useMemo(() => new Map(p.bundles.map((b) => [b.id, b])), [p.bundles])
  const grouped = !!p.groups
  const byCategory = grouped && p.groupBy === 'category'
  const byVendor = grouped && p.groupBy === 'vendor'
  const groups: Group[] = p.groups || [{ key: '__all__', name: '', icon: null, items: p.items, monthly: 0 }]
  const movableGroups = groups.filter((g) => g.key !== NONE_KEY)

  const itemProps = (s: Subscription, g: Group, index: number): ItemProps => {
    const cat = s.category_id != null ? catMap.get(s.category_id) : undefined
    const pay = s.payment_method_id != null ? payMap.get(s.payment_method_id) : undefined
    const drag_: DragHandlers = {
      onDragStart: (e) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', String(s.id))
        // 推迟一帧再改样式，免得拖动时的跟随图也变成半透明
        requestAnimationFrame(() => setDrag({ group: g.key, id: s.id }))
      },
      onDragOver: (e) => {
        if (!drag || drag.group !== g.key) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        if (over !== s.id) setOver(s.id)
      },
      onDrop: (e) => {
        e.preventDefault()
        if (drag && drag.group === g.key && drag.id !== s.id) p.onDropSub(g.key, drag.id, s.id)
        setDrag(null)
        setOver(null)
      },
      onDragEnd: () => { setDrag(null); setOver(null) },
    }
    return {
      sub: s,
      base: p.base,
      catLabel: cat ? `${cat.icon ? `${cat.icon} ` : ''}${displayName(cat.name)}` : undefined,
      payLabel: pay ? `${pay.icon ? `${pay.icon} ` : ''}${displayName(pay.name)}` : undefined,
      bundleName: s.bundle_id != null ? bundleMap.get(s.bundle_id)?.name : undefined,
      showCategory: !byCategory,
      showVendor: !byVendor,
      h: p.h,
      mode: p.mode,
      selected: p.selected.has(s.id),
      onSelect: (v) => p.onSelect([s.id], v),
      reorder: p.mode === 'reorder' ? {
        canUp: index > 0,
        canDown: index < g.items.length - 1,
        onMove: (dir) => p.onMoveSub(g.key, s.id, dir),
        drag: drag_,
        over: over === s.id && drag?.id !== s.id,
        dragging: drag?.id === s.id,
      } : undefined,
    }
  }

  const groupHead = (g: Group, inList: boolean) => {
    if (!grouped) return null
    const ids = g.items.map((s) => s.id)
    const allSel = ids.every((id) => p.selected.has(id))
    const someSel = !allSel && ids.some((id) => p.selected.has(id))
    const mi = movableGroups.findIndex((x) => x.key === g.key)
    return (
      <div className={cn('flex items-center gap-2.5', inList ? 'border-b border-line bg-surface-2/50 px-4 py-2 first:rounded-t-[var(--radius-card)]' : 'mb-3 px-1')}>
        {p.mode === 'select' && <Checkbox checked={allSel} indeterminate={someSel} onChange={(v) => p.onSelect(ids, v)} label={`${allSel ? '取消选择' : '选择'}「${g.name}」下的全部订阅`} />}
        {g.icon && <span className="text-[15px] leading-none">{g.icon}</span>}
        <h3 className={cn('font-semibold text-fg', inList ? 'text-[13px]' : 'text-[15px]')}>{g.name}</h3>
        <span className="num rounded-md bg-surface-3 px-1.5 text-[11px] leading-[18px] text-muted">{g.items.length}</span>
        {!inList && <span className="h-px flex-1 bg-line" />}
        {g.monthly > 0 && <span className={cn('num text-[12px] text-muted', inList && 'ml-auto')}>月均 {money(Math.round(g.monthly * 100) / 100, p.base)}</span>}
        {p.mode === 'reorder' && g.key !== NONE_KEY && (
          <span className={cn('flex gap-0.5', inList && !g.monthly && 'ml-auto')}>
            <Button variant="ghost" size="icon-sm" disabled={mi <= 0} aria-label={`上移分类「${g.name}」`} onClick={() => p.onMoveGroup(g.key, -1)}><ChevronUp className="size-4" /></Button>
            <Button variant="ghost" size="icon-sm" disabled={mi < 0 || mi >= movableGroups.length - 1} aria-label={`下移分类「${g.name}」`} onClick={() => p.onMoveGroup(g.key, 1)}><ChevronDown className="size-4" /></Button>
          </span>
        )}
      </div>
    )
  }

  if (p.view === 'grid') {
    return (
      <div className="space-y-7">
        {groups.map((g) => (
          <section key={g.key}>
            {groupHead(g, false)}
            <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3 2xl:grid-cols-4">
              {g.items.map((s, i) => <SubCard key={s.id} {...itemProps(s, g, i)} />)}
            </div>
          </section>
        ))}
        {p.footer}
      </div>
    )
  }

  return (
    <Card className="overflow-hidden">
      <ListHeader lead={p.mode !== 'normal'} showCategory={!byCategory} />
      {groups.map((g) => (
        <section key={g.key} className="border-b border-line last:border-b-0">
          {groupHead(g, true)}
          <div className="divide-y divide-line/70">
            {g.items.map((s, i) => <SubRow key={s.id} {...itemProps(s, g, i)} />)}
          </div>
        </section>
      ))}
      {p.footer && <div className="border-t border-line px-4 py-2.5">{p.footer}</div>}
    </Card>
  )
}
