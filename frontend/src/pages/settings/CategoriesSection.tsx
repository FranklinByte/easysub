import { useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, GripVertical, Lock, MoreHorizontal, Pencil, Plus, Tags, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { qk, useCategories, useSubscriptions } from '@/api/hooks'
import type { Category } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/Button'
import { Dialog, useConfirm } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { Badge, Menu, Skeleton, Tip } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { displayName } from '@/lib/format'
import { EmojiPicker, Panel, errText, tint } from './kit'

/** 按用户保存的顺序排：保存过的在前，其余按 sort、id */
function orderCategories(list: Category[], saved: number[] | null | undefined) {
  const byId = new Map(list.map((c) => [c.id, c]))
  const out: Category[] = []
  const seen = new Set<number>()
  for (const id of saved || []) {
    const c = byId.get(id)
    if (c && !seen.has(id)) { out.push(c); seen.add(id) }
  }
  const rest = list.filter((c) => !seen.has(c.id)).sort((a, b) => (a.sort - b.sort) || (a.id - b.id))
  return [...out, ...rest]
}

export function CategoriesSection() {
  const { user, updateMe } = useAuth()
  const cats = useCategories()
  const subs = useSubscriptions()
  const qc = useQueryClient()
  const confirm = useConfirm()

  const [localOrder, setLocalOrder] = useState<number[] | null>(null)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [editing, setEditing] = useState<Category | 'new' | null>(null)
  const [dragId, setDragId] = useState<number | null>(null)
  const [overId, setOverId] = useState<number | null>(null)
  // 只有按住左侧手柄时整行才可拖动，避免误拖和影响选中文字
  const [armed, setArmed] = useState<number | null>(null)

  const ordered = useMemo(
    () => orderCategories(cats.data || [], localOrder ?? user?.category_order),
    [cats.data, localOrder, user?.category_order],
  )
  const usage = useMemo(() => {
    const m = new Map<number, number>()
    for (const s of subs.data || []) if (s.category_id != null) m.set(s.category_id, (m.get(s.category_id) || 0) + 1)
    return m
  }, [subs.data])

  // ---- 顺序保存：连续点击时合并成一次请求；离开页面前把没发出去的保存掉 ----
  const pending = useRef<number[] | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const flush = useRef<() => void>(() => {})
  flush.current = () => {
    const ids = pending.current
    if (!ids) return
    pending.current = null
    setSaveState('saving')
    updateMe({ category_order: ids })
      .then(() => { setSaveState('saved'); setLocalOrder(null) })
      .catch((err) => { toast.error(errText(err, '顺序保存失败')); setSaveState('idle'); setLocalOrder(null) })
  }
  useEffect(() => () => { window.clearTimeout(timer.current); flush.current() }, [])

  const commitOrder = (ids: number[]) => {
    setLocalOrder(ids)
    setSaveState('idle')
    pending.current = ids
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => flush.current(), 600)
  }

  const move = (id: number, dir: -1 | 1) => {
    const ids = ordered.map((c) => c.id)
    const i = ids.indexOf(id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    commitOrder(ids)
  }

  const dropOn = (targetId: number) => {
    if (dragId == null || dragId === targetId) return
    const ids = ordered.map((c) => c.id)
    const from = ids.indexOf(dragId)
    const to = ids.indexOf(targetId)
    if (from < 0 || to < 0) return
    ids.splice(to, 0, ids.splice(from, 1)[0])
    commitOrder(ids)
  }

  const remove = async (c: Category) => {
    const n = usage.get(c.id) || 0
    const ok = await confirm({
      title: `删除分类「${displayName(c.name)}」？`,
      desc: n ? `有 ${n} 个订阅在用这个分类，删除后它们会变成「未分类」。此操作不能撤销。` : '此操作不能撤销。',
      confirmText: '删除',
      danger: true,
    })
    if (!ok) return
    try {
      await api.del(`/api/categories/${c.id}`)
      await qc.invalidateQueries({ queryKey: qk.categories })
      qc.invalidateQueries({ queryKey: qk.subscriptions })
      qc.invalidateQueries({ queryKey: ['reports'] })
      toast.success('分类已删除')
    } catch (err) {
      toast.error(errText(err, '删除失败'))
    }
  }

  const customCount = ordered.filter((c) => !c.is_system).length

  return (
    <div className="space-y-5">
      <Panel
        icon={<Tags />}
        title="分类"
        desc={cats.data ? `共 ${ordered.length} 个，其中自定义 ${customCount} 个。顺序会用在订阅页的分组和下拉框里` : '订阅分组用的分类'}
        action={<Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>新建分类</Button>}
        bodyClassName="px-2 pb-2 sm:px-3 sm:pb-3"
      >
        <div className="flex items-center justify-between gap-3 px-3 pb-2 text-[13px] text-faint">
          <span><span className="hidden sm:inline">拖动左侧手柄或</span>用箭头调整顺序</span>
          <span className={cn('transition-opacity', saveState === 'idle' ? 'opacity-0' : 'opacity-100', saveState === 'saved' && 'text-ok')}>
            {saveState === 'saving' ? '正在保存…' : '顺序已保存'}
          </span>
        </div>
        {cats.isLoading ? (
          <div className="space-y-2 px-3 pb-3">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : (
          <ul>
            {ordered.map((c, idx) => {
              const n = usage.get(c.id) || 0
              return (
                <li
                  key={c.id}
                  draggable={armed === c.id}
                  onDragStart={(e) => { setDragId(c.id); e.dataTransfer.effectAllowed = 'move' }}
                  onDragOver={(e) => { if (dragId != null) { e.preventDefault(); setOverId(c.id) } }}
                  onDragLeave={() => setOverId((v) => (v === c.id ? null : v))}
                  onDrop={(e) => { e.preventDefault(); dropOn(c.id); setDragId(null); setOverId(null) }}
                  onDragEnd={() => { setDragId(null); setOverId(null); setArmed(null) }}
                  className={cn(
                    'group flex items-center gap-2 rounded-[var(--radius-card)] border border-transparent px-2 py-2 transition-colors hover:bg-surface-2 sm:gap-3',
                    dragId === c.id && 'opacity-40',
                    overId === c.id && dragId !== c.id && 'border-accent/40 bg-accent-soft',
                  )}
                >
                  <span
                    onMouseDown={() => setArmed(c.id)}
                    onMouseUp={() => setArmed(null)}
                    className="hidden cursor-grab text-faint group-hover:text-muted active:cursor-grabbing sm:block"
                    aria-hidden
                  >
                    <GripVertical className="size-4" />
                  </span>
                  <div
                    className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-card)] border border-line text-[18px]"
                    style={{ backgroundColor: tint(c.color, 0.16), borderColor: tint(c.color, 0.35) }}
                  >
                    {c.icon || <Tags className="size-4 text-muted" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-fg">{displayName(c.name)}</span>
                      {c.is_system && <Badge tone="muted" className="hidden sm:inline-flex">系统</Badge>}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted">
                      {c.color && <span className="size-2 rounded-full" style={{ backgroundColor: c.color }} />}
                      <span>{n ? `${n} 个订阅` : '暂无订阅'}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button variant="ghost" size="icon-sm" aria-label="上移" disabled={idx === 0} onClick={() => move(c.id, -1)}><ArrowUp className="size-3.5" /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label="下移" disabled={idx === ordered.length - 1} onClick={() => move(c.id, 1)}><ArrowDown className="size-3.5" /></Button>
                    {c.is_system ? (
                      <Tip content="系统预置分类，不能修改或删除，可以调整顺序">
                        <span className="grid size-7 place-items-center text-faint" aria-label="系统预置分类"><Lock className="size-3.5" /></span>
                      </Tip>
                    ) : (
                      <>
                        <div className="hidden items-center gap-0.5 sm:flex">
                          <Tip content="编辑"><Button variant="ghost" size="icon-sm" aria-label={`编辑 ${c.name}`} onClick={() => setEditing(c)}><Pencil className="size-3.5" /></Button></Tip>
                          <Tip content="删除"><Button variant="ghost" size="icon-sm" aria-label={`删除 ${c.name}`} onClick={() => remove(c)} className="hover:bg-late-soft hover:text-late"><Trash2 className="size-3.5" /></Button></Tip>
                        </div>
                        <div className="sm:hidden">
                          <Menu
                            trigger={<Button variant="ghost" size="icon-sm" aria-label="更多操作"><MoreHorizontal className="size-4" /></Button>}
                            items={[
                              { label: '编辑', icon: <Pencil />, onSelect: () => setEditing(c) },
                              { label: '删除', icon: <Trash2 />, onSelect: () => remove(c), danger: true },
                            ]}
                          />
                        </div>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Panel>

      <CategoryDialog
        key={editing === 'new' ? 'new' : editing?.id ?? 'none'}
        target={editing}
        onClose={() => setEditing(null)}
      />
    </div>
  )
}

function readSeriesColors(): string[] {
  if (typeof window === 'undefined') return []
  const css = getComputedStyle(document.documentElement)
  return Array.from({ length: 8 }, (_, i) => css.getPropertyValue(`--color-series-${i + 1}`).trim()).filter((v) => /^#[0-9a-f]{6}$/i.test(v))
}

function CategoryDialog({ target, onClose }: { target: Category | 'new' | null; onClose: () => void }) {
  const qc = useQueryClient()
  const editing = target && target !== 'new' ? target : null
  const presets = useMemo(readSeriesColors, [])
  const [name, setName] = useState(editing?.name ?? '')
  const [icon, setIcon] = useState(editing?.icon ?? '📦')
  const [color, setColor] = useState(editing?.color ?? presets[0] ?? '#338ced')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) { toast.error('请填写分类名称'); return }
    setBusy(true)
    const body = { name: n, icon: icon.trim() || null, color: color || null, sort: editing?.sort ?? 0 }
    try {
      if (editing) await api.put(`/api/categories/${editing.id}`, body)
      else await api.post('/api/categories', body)
      await qc.invalidateQueries({ queryKey: qk.categories })
      toast.success(editing ? '分类已更新' : '分类已创建')
      onClose()
    } catch (err) {
      toast.error(errText(err, '保存失败'))
    } finally {
      setBusy(false)
    }
  }

  const validColor = /^#[0-9a-f]{6}$/i.test(color)

  return (
    <Dialog
      open={!!target}
      onOpenChange={(o) => { if (!o) onClose() }}
      title={editing ? '编辑分类' : '新建分类'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>取消</Button>
          <Button variant="primary" type="submit" form="cat-form" loading={busy} disabled={!name.trim()}>{editing ? '保存' : '创建'}</Button>
        </>
      }
    >
      <form id="cat-form" onSubmit={submit} className="space-y-5">
        <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface-2/60 p-3">
          <div className="grid size-12 shrink-0 place-items-center rounded-[var(--radius-card)] border text-[24px]" style={{ backgroundColor: tint(color, 0.16), borderColor: tint(color, 0.4) }}>
            {icon || <Tags className="size-5 text-muted" />}
          </div>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-medium text-fg">{name.trim() || '分类名称'}</div>
            <div className="text-[13px] text-muted">预览</div>
          </div>
        </div>

        <Field label="名称" required htmlFor="cat-name">
          <Input id="cat-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={64} placeholder="例如：开发工具" autoFocus />
        </Field>

        <Field label="图标" hint="点选一个，或在输入框里直接输入任意 Emoji" htmlFor="cat-icon">
          <div className="space-y-2">
            <Input id="cat-icon" value={icon} onChange={(e) => setIcon(e.target.value)} maxLength={16} className="w-24 text-center text-[18px]" />
            <EmojiPicker value={icon} onChange={setIcon} />
          </div>
        </Field>

        <Field label="颜色">
          <div className="flex flex-wrap items-center gap-2">
            {presets.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setColor(p)}
                aria-label={`颜色 ${p}`}
                aria-pressed={color.toLowerCase() === p.toLowerCase()}
                className={cn('size-8 rounded-full border-2 transition-transform hover:scale-110', color.toLowerCase() === p.toLowerCase() ? 'border-fg' : 'border-transparent')}
                style={{ backgroundColor: p }}
              />
            ))}
            <label className="relative flex h-8 cursor-pointer items-center gap-2 rounded-full border border-line bg-surface-2 pr-3 pl-1 text-[13px] text-muted hover:border-line-strong">
              <span className="size-6 rounded-full border border-line" style={{ backgroundColor: validColor ? color : undefined }} />
              自定义
              <input type="color" value={validColor ? color : '#338ced'} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="自定义颜色" />
            </label>
          </div>
        </Field>
      </form>
    </Dialog>
  )
}
