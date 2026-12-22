// 多选模式底部的批量操作条
import { FolderInput, Pause, Play, RefreshCw, Trash2, X } from 'lucide-react'
import type { Category } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { Menu } from '@/components/ui/misc'
import { displayName } from '@/lib/format'
import { DangerTextButton } from './inputs'
import { Checkbox } from './parts'

export function BulkBar({ count, visibleCount, allVisibleSelected, busy, categories, onToggleAll, onRenew, onActive, onCategory, onDelete, onDone }: {
  count: number
  visibleCount: number
  allVisibleSelected: boolean
  busy: boolean
  categories: Category[]
  onToggleAll: () => void
  onRenew: () => void
  onActive: (v: boolean) => void
  onCategory: (id: number | null) => void
  onDelete: () => void
  onDone: () => void
}) {
  const none = count === 0 || busy
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom)+0.75rem)] z-30 px-3 sm:px-6 lg:bottom-5 lg:left-60 lg:px-8">
      <div
        role="toolbar"
        aria-label="批量操作"
        className="pointer-events-auto mx-auto flex max-w-4xl flex-wrap items-center gap-x-2 gap-y-2 rounded-[var(--radius-card)] border border-line-strong bg-surface-2/95 p-2 shadow-[var(--shadow-pop)] backdrop-blur-xl data-[state=open]:animate-pop-in"
      >
        <div className="flex items-center gap-2.5 pl-1.5">
          <Checkbox checked={allVisibleSelected} indeterminate={!allVisibleSelected && count > 0} onChange={onToggleAll} label={allVisibleSelected ? '取消全选' : `全选当前 ${visibleCount} 项`} />
          <span className="num text-[14px] font-medium whitespace-nowrap text-fg" role="status">已选 {count} 项</span>
        </div>
        <div className="order-last -mx-2 flex w-[calc(100%+1rem)] items-center gap-1 overflow-x-auto px-2 sm:order-none sm:mx-0 sm:w-auto sm:flex-1 sm:justify-center sm:overflow-visible sm:px-0">
          <Button size="sm" variant="ghost" icon={<RefreshCw className="size-3.5" />} disabled={none} onClick={onRenew}>续费</Button>
          <Button size="sm" variant="ghost" icon={<Play className="size-3.5" />} disabled={none} onClick={() => onActive(true)}>启用</Button>
          <Button size="sm" variant="ghost" icon={<Pause className="size-3.5" />} disabled={none} onClick={() => onActive(false)}>停用</Button>
          <Menu
            align="start"
            items={[
              { label: '未分类', onSelect: () => onCategory(null) },
              'sep',
              ...categories.map((c) => ({ label: `${c.icon ? `${c.icon} ` : ''}${displayName(c.name)}`, onSelect: () => onCategory(c.id) })),
            ]}
            trigger={<Button size="sm" variant="ghost" icon={<FolderInput className="size-3.5" />} disabled={none}>移到分类</Button>}
          />
          <DangerTextButton size="sm" icon={<Trash2 />} disabled={none} onClick={onDelete}>删除</DangerTextButton>
        </div>
        <Button size="sm" variant="secondary" icon={<X className="size-3.5" />} onClick={onDone} className="ml-auto sm:ml-0">完成</Button>
      </div>
    </div>
  )
}
