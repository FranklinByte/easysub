// 图标挑选面板：内置图库 / Emoji / 图片网址 / 上传
import { Download, ImageUp, Link2, Loader2, Search, Smile, Trash2, Images } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { api, request } from '@/api/client'
import { isImageIcon, SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { cn } from '@/lib/cn'
import { displayName } from '@/lib/format'
import { Segmented } from './inputs'
import { useIconLibrary, type LibraryItem } from './iconLibrary'

type Tab = 'library' | 'emoji' | 'url' | 'upload'

const EMOJIS = [
  '📺', '🎬', '🎵', '🎧', '🤖', '🧠', '🎮', '🕹️', '🖥️', '💻', '☁️', '🗄️', '🌐', '🔗', '📱', '📶',
  '💳', '🏦', '📚', '🎓', '📰', '✍️', '💪', '🧘', '📦', '🛒', '🍔', '☕', '🚗', '✈️', '🏠', '💡',
  '🔒', '🔑', '🛡️', '📧', '💬', '📷', '🎨', '🧩', '⚙️', '🛠️', '📈', '💰', '🎁', '❤️', '⭐', '🔥',
]

const ALLOWED = ['.png', '.jpg', '.jpeg', '.svg', '.webp', '.gif', '.ico']
const MAX_BYTES = 2 * 1024 * 1024
const PAGE = 72

export function IconPicker({ value, name, onChange, onPickService }: {
  value: string
  name: string
  onChange: (icon: string) => void
  /** 名称还空着时，从图库选的服务会顺便填入名称、官网、分类 */
  onPickService?: (item: LibraryItem) => void
}) {
  const [tab, setTab] = useState<Tab>('library')
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-surface-2/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented<Tab>
          size="sm"
          value={tab}
          onChange={setTab}
          className="max-w-full"
          options={[
            { value: 'library', label: <><Images />图库</> },
            { value: 'emoji', label: <><Smile />Emoji</> },
            { value: 'url', label: <><Link2 />网址</> },
            { value: 'upload', label: <><ImageUp />上传</> },
          ]}
        />
        {value && (
          <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => onChange('')}>
            用首字
          </Button>
        )}
      </div>
      <div className="mt-3">
        {tab === 'library' && <LibraryTab value={value} name={name} onChange={onChange} onPickService={onPickService} />}
        {tab === 'emoji' && <EmojiTab value={value} onChange={onChange} />}
        {tab === 'url' && <UrlTab value={value} name={name} onChange={onChange} />}
        {tab === 'upload' && <UploadTab name={name} value={value} onChange={onChange} />}
      </div>
    </div>
  )
}

function LibraryTab({ value, name, onChange, onPickService }: {
  value: string; name: string; onChange: (v: string) => void; onPickService?: (item: LibraryItem) => void
}) {
  const lib = useIconLibrary()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const [limit, setLimit] = useState(PAGE)

  const cats = useMemo(() => {
    const m = new Map<string, { key: string; label: string; n: number }>()
    for (const it of lib.data || []) {
      const g = m.get(it.category) || { key: it.category, label: displayName(it.category_label), n: 0 }
      g.n++
      m.set(it.category, g)
    }
    return [...m.values()]
  }, [lib.data])

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return (lib.data || []).filter((it) =>
      (cat === 'all' || it.category === cat) && (!needle || it.name.toLowerCase().includes(needle) || it.domain.includes(needle)))
  }, [lib.data, q, cat])

  if (lib.isLoading) return <div className="flex h-24 items-center justify-center text-[14px] text-muted"><Loader2 className="mr-2 size-4 animate-spin" />正在加载图库…</div>
  if (lib.isError) {
    return (
      <div className="flex h-24 flex-col items-center justify-center gap-2 text-[14px] text-late">
        图库加载失败
        <Button size="sm" onClick={() => lib.refetch()}>重试</Button>
      </div>
    )
  }
  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-faint" />
        <Input value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE) }} placeholder={`搜索 ${lib.data?.length ?? 0} 个常见服务…`} className="pl-8 text-[14px]" aria-label="搜索图库" />
      </div>
      <div className="-mx-3 mt-2 overflow-x-auto px-3 pb-1">
        <div className="flex w-max gap-1">
          {[{ key: 'all', label: '全部', n: lib.data?.length ?? 0 }, ...cats].map((c) => (
            <button key={c.key} type="button" onClick={() => { setCat(c.key); setLimit(PAGE) }}
              className={cn('h-6 rounded-full border px-2 text-[13px] whitespace-nowrap transition-colors',
                cat === c.key ? 'border-accent/50 bg-accent-soft text-accent-strong' : 'border-line text-muted hover:text-fg')}>
              {c.label}
            </button>
          ))}
        </div>
      </div>
      {!name.trim() && onPickService && <p className="mt-1.5 text-[13px] text-faint">名称还没填时，点选服务会一并填入名称、官网和分类。</p>}
      <div className="mt-2 grid max-h-60 grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-1.5 overflow-y-auto pr-1">
        {items.slice(0, limit).map((it) => (
          <button
            key={it.slug}
            type="button"
            title={it.name}
            aria-label={it.name}
            aria-pressed={value === it.icon}
            onClick={() => {
              onChange(it.icon)
              if (!name.trim()) onPickService?.(it)
            }}
            className={cn(
              'flex flex-col items-center gap-1 rounded-lg border p-1.5 text-center transition-colors',
              value === it.icon ? 'border-accent bg-accent-soft' : 'border-transparent hover:border-line-strong hover:bg-surface-3',
            )}
          >
            <span className="grid size-8 place-items-center overflow-hidden rounded-lg bg-white/90">
              <img src={it.icon} alt="" loading="lazy" decoding="async" className="size-[22px] object-contain" />
            </span>
            <span className="w-full truncate text-[12px] text-muted">{it.name}</span>
          </button>
        ))}
      </div>
      {items.length === 0 && <p className="py-6 text-center text-[14px] text-muted">没有找到，可以换个关键字，或用网址 / 上传。</p>}
      {items.length > limit && (
        <div className="mt-2 text-center">
          <Button size="sm" variant="ghost" onClick={() => setLimit((n) => n + PAGE * 2)}>再显示 {Math.min(PAGE * 2, items.length - limit)} 个（共 {items.length}）</Button>
        </div>
      )}
    </div>
  )
}

function EmojiTab({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const isEmoji = !!value && !isImageIcon(value)
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <Input value={isEmoji ? value : ''} onChange={(e) => onChange(e.target.value.trim().slice(0, 8))} placeholder="粘贴或输入一个 emoji / 文字" className="text-[14px]" aria-label="emoji 图标" />
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(36px,1fr))] gap-1">
        {EMOJIS.map((e) => (
          <button key={e} type="button" onClick={() => onChange(e)} aria-label={`使用 ${e}`} aria-pressed={value === e}
            className={cn('grid h-9 place-items-center rounded-lg border text-[20px] transition-colors',
              value === e ? 'border-accent bg-accent-soft' : 'border-transparent hover:border-line-strong hover:bg-surface-3')}>
            {e}
          </button>
        ))}
      </div>
    </div>
  )
}

function UrlTab({ value, name, onChange }: { value: string; name: string; onChange: (v: string) => void }) {
  const [url, setUrl] = useState(value.startsWith('http') ? value : '')
  const [busy, setBusy] = useState(false)
  const valid = /^https?:\/\/\S+$/i.test(url.trim())
  const importIt = async () => {
    setBusy(true)
    try {
      const r = await api.post<{ url: string }>('/api/icons/from-url', { url: url.trim() })
      onChange(r.url)
      toast.success('图标已下载到服务器')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '下载失败')
    } finally { setBusy(false) }
  }
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <SubIcon icon={valid ? url.trim() : value} name={name} size={36} />
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/logo.png" className="min-w-0 flex-1 text-[14px]" aria-label="图标网址" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="primary" icon={<Download className="size-3.5" />} disabled={!valid} loading={busy} onClick={importIt}>下载到本地</Button>
        <Button size="sm" disabled={!valid || busy} onClick={() => onChange(url.trim())}>直接引用网址</Button>
      </div>
      <p className="text-[13px] text-faint">推荐「下载到本地」：图标保存在你的服务器上，原网站失效也不影响显示。</p>
    </div>
  )
}

function UploadTab({ name, value, onChange }: { name: string; value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const upload = async (file: File | undefined) => {
    if (!file) return
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
    if (!ALLOWED.includes(ext)) return toast.error(`不支持的格式：${ext || '未知'}`)
    if (file.size > MAX_BYTES) return toast.error('图标过大（上限 2MB）')
    const fd = new FormData()
    fd.append('file', file)
    setBusy(true)
    try {
      const r = await request<{ url: string }>('/api/icons/upload', { method: 'POST', formData: fd })
      onChange(r.url)
      toast.success('图标已上传')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '上传失败')
    } finally {
      setBusy(false)
      if (ref.current) ref.current.value = ''
    }
  }
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files[0]) }}
      className={cn('flex flex-col items-center gap-2 rounded-[var(--radius-card)] border border-dashed px-4 py-5 text-center transition-colors',
        over ? 'border-accent bg-accent-soft' : 'border-line-strong')}
    >
      <SubIcon icon={isImageIcon(value) ? value : null} name={name} size={40} />
      <div className="text-[14px] text-soft">把图片拖到这里，或</div>
      <Button size="sm" variant="primary" loading={busy} icon={<ImageUp className="size-3.5" />} onClick={() => ref.current?.click()}>选择图片</Button>
      <div className="text-[13px] text-faint">PNG / JPG / SVG / WebP / GIF / ICO，最大 2MB</div>
      <input ref={ref} type="file" accept={ALLOWED.join(',') + ',image/*'} hidden onChange={(e) => upload(e.target.files?.[0])} />
    </div>
  )
}
