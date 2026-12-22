import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, Code2, KeyRound, Plus, Trash2, TriangleAlert, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { Button } from '@/components/ui/Button'
import { useConfirm } from '@/components/ui/Dialog'
import { Input } from '@/components/ui/Field'
import { Skeleton, Tip } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { dateTime } from '@/lib/format'
import { CodeBlock, CopyButton, Panel, errText } from './kit'

interface ApiToken {
  id: number
  name: string
  created_at: string
  last_used_at: string | null
}

const KEY = ['api-tokens']

export function ApiTokensCard() {
  const qc = useQueryClient()
  const confirm = useConfirm()
  const q = useQuery({ queryKey: KEY, queryFn: () => api.get<ApiToken[]>('/api/me/tokens') })
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<{ name: string; token: string } | null>(null)
  const [showHelp, setShowHelp] = useState(false)

  const create = async (e: FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    setBusy(true)
    try {
      const r = await api.post<{ id: number; name: string; token: string }>('/api/me/tokens', { name: n })
      setCreated({ name: r.name, token: r.token })
      setName('')
      qc.invalidateQueries({ queryKey: KEY })
    } catch (err) {
      toast.error(errText(err, '创建失败'))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (t: ApiToken) => {
    const ok = await confirm({
      title: `删除令牌「${t.name}」？`,
      desc: '正在使用这个令牌的脚本或 Home Assistant 会立刻无法访问，此操作不能撤销。',
      confirmText: '删除',
      danger: true,
    })
    if (!ok) return
    try {
      await api.del(`/api/me/tokens/${t.id}`)
      qc.invalidateQueries({ queryKey: KEY })
      toast.success('令牌已删除')
    } catch (err) {
      toast.error(errText(err, '删除失败'))
    }
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const sample = created?.token || '<你的令牌>'
  const curl = `curl -H "Authorization: Bearer ${sample}" \\\n  "${origin}/api/integrations/summary?days=30"`
  const ha = [
    'sensor:',
    '  - platform: rest',
    '    name: 省心订阅',
    `    resource: ${origin}/api/integrations/summary`,
    '    headers:',
    `      Authorization: Bearer ${sample}`,
    '    value_template: "{{ value_json.upcoming_count }}"',
    '    json_attributes: [monthly_spend, overdue_count, active_count, upcoming]',
    '    scan_interval: 3600',
  ].join('\n')

  const list = q.data || []

  return (
    <Panel
      icon={<KeyRound />}
      title="API 令牌"
      desc="给脚本、Home Assistant 等自动化工具用，可以代替账号密码访问接口，权限和你的账号相同"
    >
      <form onSubmit={create} className="flex gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="令牌名称，例如 Home Assistant" maxLength={64} aria-label="令牌名称" className="min-w-0 flex-1" />
        <Button type="submit" variant="primary" icon={<Plus className="size-4" />} loading={busy} disabled={!name.trim()}>
          创建<span className="hidden sm:inline">令牌</span>
        </Button>
      </form>

      {created && (
        <div className="mt-4 rounded-[var(--radius-card)] border border-accent/30 bg-accent-soft p-4 animate-pop-in">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2 text-[14px] text-soft">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-soon" />
              <span>令牌「<b className="font-medium text-fg">{created.name}</b>」已创建。<b className="font-medium text-fg">它只显示这一次</b>，请现在复制并妥善保存。</span>
            </div>
            <Button variant="ghost" size="icon-sm" aria-label="我已保存，关闭" onClick={() => setCreated(null)}><X className="size-4" /></Button>
          </div>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="min-w-0 flex-1 rounded-lg border border-line bg-bg/70 px-3 py-2 font-mono text-[13px] break-all text-fg select-all">{created.token}</code>
            <CopyButton text={created.token} label="复制令牌" variant="primary" toastText="令牌已复制" />
          </div>
        </div>
      )}

      <div className="mt-4">
        {q.isLoading ? (
          <div className="space-y-2">{[0, 1].map((i) => <Skeleton key={i} className="h-14" />)}</div>
        ) : list.length === 0 ? (
          <div className="rounded-[var(--radius-card)] border border-dashed border-line px-4 py-6 text-center text-[14px] text-muted">还没有令牌</div>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line">
            {list.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-3.5 py-3 transition-colors hover:bg-surface-2/60">
                <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-3 text-muted"><KeyRound className="size-4" /></div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-fg">{t.name}</div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 text-[13px] text-muted">
                    <span>创建于 {dateTime(t.created_at)}</span>
                    <span className={cn(!t.last_used_at && 'text-faint')}>{t.last_used_at ? `最近使用 ${dateTime(t.last_used_at)}` : '从未使用'}</span>
                  </div>
                </div>
                <Tip content="删除令牌">
                  <Button variant="ghost" size="icon-sm" aria-label={`删除令牌 ${t.name}`} onClick={() => remove(t)} className="hover:bg-late-soft hover:text-late">
                    <Trash2 className="size-4" />
                  </Button>
                </Tip>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-4 rounded-[var(--radius-card)] border border-line">
        <button
          type="button"
          onClick={() => setShowHelp((v) => !v)}
          aria-expanded={showHelp}
          className="flex w-full items-center gap-2 px-3.5 py-3 text-left text-[14px] text-soft hover:text-fg"
        >
          <Code2 className="size-4 text-faint" />
          <span className="flex-1">怎么用？接入 Home Assistant 或脚本</span>
          <ChevronDown className={cn('size-4 text-faint transition-transform', showHelp && 'rotate-180')} />
        </button>
        {showHelp && (
          <div className="space-y-3 border-t border-line px-3.5 pt-3 pb-3.5 text-[14px] text-muted">
            <p>
              在请求头里带上 <code className="rounded bg-surface-3 px-1 font-mono text-[13px] text-soft">Authorization: Bearer 令牌</code> 即可访问接口。
              推荐用摘要接口 <code className="rounded bg-surface-3 px-1 font-mono text-[13px] text-soft">/api/integrations/summary</code>，
              它返回未来 N 天（<code className="font-mono text-[13px]">days</code>，默认 30）要续费的项目、已过期数量和每月支出。
            </p>
            <CodeBlock label="命令行测试" code={curl} />
            <CodeBlock label="Home Assistant · configuration.yaml" code={ha} />
          </div>
        )}
      </div>
    </Panel>
  )
}
