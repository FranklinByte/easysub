// 订阅页工具栏：搜索、筛选、排序、视图切换、状态标签页
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Check, LayoutGrid, LayoutList, ListFilter, Search, X } from 'lucide-react'
import { forwardRef, useState } from 'react'
import type { Bundle, Category, PaymentMethod } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { Input, NativeSelect } from '@/components/ui/Field'
import { Menu, Tabs, type MenuItem } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { displayName } from '@/lib/format'
import { Segmented, ToggleButton } from './inputs'
import {
  activeFilterCount, SORT_OPTIONS, STATUS_TABS, type Filters, type RefFilter, type StatusFilter, type ViewPrefs,
} from './model'

interface Props {
  filters: Filters
  onFilters: (f: Filters) => void
  counts: Record<StatusFilter, number>
  refCounts: { category: Map<string, number>; payment: Map<string, number>; bundle: Map<string, number> }
  prefs: ViewPrefs
  onPrefs: (p: ViewPrefs) => void
  categories: Category[]
  payments: PaymentMethod[]
  bundles: Bundle[]
  disabled?: boolean
}

function RefSelect({ label, value, onChange, options, counts, noneLabel, className }: {
  label: string
  value: RefFilter
  onChange: (v: RefFilter) => void
  options: { id: number; name: string; icon?: string | null }[]
  counts: Map<string, number>
  noneLabel: string
  className?: string
}) {
  return (
    <div className={className}>
    <NativeSelect
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as RefFilter)}
      className={cn('text-[13px]', value !== 'all' && 'border-accent/60! text-accent-strong!')}
    >
      <option value="all">全部{label}</option>
      {((counts.get('none') ?? 0) > 0 || value === 'none') && <option value="none">{noneLabel}（{counts.get('none') ?? 0}）</option>}
      {options.map((o) => {
        const n = counts.get(String(o.id)) ?? 0
        return <option key={o.id} value={String(o.id)} disabled={n === 0 && value !== String(o.id)}>{o.icon ? `${o.icon} ` : ''}{displayName(o.name)}{n ? `（${n}）` : ''}</option>
      })}
    </NativeSelect>
    </div>
  )
}

export const Toolbar = forwardRef<HTMLInputElement, Props>(function Toolbar(p, searchRef) {
  const [panel, setPanel] = useState(false)
  const nFilters = activeFilterCount(p.filters)
  const set = (patch: Partial<Filters>) => p.onFilters({ ...p.filters, ...patch })
  const sortLabel = SORT_OPTIONS.find((o) => o.value === p.prefs.sort)?.label
  const custom = p.prefs.sort === 'custom'

  const sortItems: (MenuItem | 'sep')[] = [
    ...SORT_OPTIONS.map((o) => ({
      label: o.label,
      icon: p.prefs.sort === o.value ? <Check /> : <span className="size-4" />,
      onSelect: () => p.onPrefs({ ...p.prefs, sort: o.value, dir: p.prefs.sort === o.value ? p.prefs.dir : o.defaultDir }),
    })),
    'sep',
    {
      label: p.prefs.dir === 'asc' ? '当前：升序（点击切换为降序）' : '当前：降序（点击切换为升序）',
      icon: p.prefs.dir === 'asc' ? <ArrowUpNarrowWide /> : <ArrowDownWideNarrow />,
      disabled: custom,
      onSelect: () => p.onPrefs({ ...p.prefs, dir: p.prefs.dir === 'asc' ? 'desc' : 'asc' }),
    },
    {
      label: custom ? '按分类分组（自定义顺序时始终分组）' : '按分类分组',
      icon: p.prefs.group || custom ? <Check /> : <span className="size-4" />,
      disabled: custom,
      onSelect: () => p.onPrefs({ ...p.prefs, group: !p.prefs.group }),
    },
  ]

  const selects = (cls?: string) => (
    <>
      <RefSelect label="分类" noneLabel="未分类" value={p.filters.category} onChange={(v) => set({ category: v })} options={p.categories} counts={p.refCounts.category} className={cls} />
      <RefSelect label="付款方式" noneLabel="未设置付款方式" value={p.filters.payment} onChange={(v) => set({ payment: v })} options={p.payments} counts={p.refCounts.payment} className={cls} />
      {p.bundles.length > 0 && (
        <RefSelect label="组合" noneLabel="不在组合中" value={p.filters.bundle} onChange={(v) => set({ bundle: v })} options={p.bundles} counts={p.refCounts.bundle} className={cls} />
      )}
    </>
  )

  return (
    <div className={cn('space-y-3', p.disabled && 'pointer-events-none opacity-50')} aria-disabled={p.disabled}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 basis-full sm:min-w-48 sm:flex-1 xl:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
          <Input
            ref={searchRef}
            type="search"
            value={p.filters.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder="搜索名称、套餐、备注、IP…"
            aria-label="搜索订阅"
            className="pr-9 pl-9 [&::-webkit-search-cancel-button]:hidden"
          />
          {p.filters.q ? (
            <button type="button" aria-label="清空搜索" onClick={() => set({ q: '' })} className="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted hover:bg-surface-3 hover:text-fg">
              <X className="size-3.5" />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-line px-1.5 text-[11px] leading-[18px] text-faint sm:block">/</kbd>
          )}
        </div>
        <div className="hidden items-center gap-2 xl:flex">{selects('w-36')}</div>
        <ToggleButton
          active={panel || nFilters > 0}
          icon={<ListFilter />}
          onClick={() => setPanel((v) => !v)}
          aria-expanded={panel}
          className="xl:hidden"
        >
          筛选{nFilters > 0 && <span className="num grid size-[18px] place-items-center rounded-full bg-accent text-[11px] font-semibold text-on-accent">{nFilters}</span>}
        </ToggleButton>
        {nFilters > 0 && (
          <div className="hidden xl:block">
            <Button variant="ghost" size="sm" onClick={() => set({ category: 'all', payment: 'all', bundle: 'all' })}>清除筛选</Button>
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Menu
            items={sortItems}
            trigger={
              <Button variant="secondary" icon={custom ? null : p.prefs.dir === 'asc' ? <ArrowUpNarrowWide className="size-4" /> : <ArrowDownWideNarrow className="size-4" />}>
                <span className="text-muted">排序</span>{sortLabel}
              </Button>
            }
          />
          <Segmented
            value={p.prefs.view}
            onChange={(v) => p.onPrefs({ ...p.prefs, view: v })}
            options={[
              { value: 'list', label: <LayoutList />, title: '列表视图' },
              { value: 'grid', label: <LayoutGrid />, title: '卡片视图' },
            ]}
          />
        </div>
      </div>

      {panel && (
        <div className="grid gap-2 rounded-xl border border-line bg-surface p-2.5 sm:grid-cols-3 xl:hidden">
          {selects()}
          {nFilters > 0 && (
            <Button variant="ghost" size="sm" onClick={() => set({ category: 'all', payment: 'all', bundle: 'all' })} className="justify-center sm:col-span-3">清除筛选</Button>
          )}
        </div>
      )}

      <div className="-mx-4 overflow-x-auto px-4 pb-0.5 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <Tabs
          value={p.filters.status}
          onChange={(v) => set({ status: v as StatusFilter })}
          items={STATUS_TABS.map((t) => ({
            value: t.value,
            label: (
              <span className="flex items-center gap-1.5">
                {t.value !== 'all' && <span className={cn('size-1.5 rounded-full', {
                  soon: 'bg-soon', late: 'bg-late', ok: 'bg-ok', paused: 'bg-faint', lifetime: 'bg-info',
                }[t.value])} />}
                {t.label}
              </span>
            ),
            count: p.counts[t.value],
          }))}
        />
      </div>
    </div>
  )
})
