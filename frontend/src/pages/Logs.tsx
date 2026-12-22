import { AlertCircle, ClipboardCopy, Info, RefreshCw, ScrollText, Search, TriangleAlert, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input, NativeSelect } from '@/components/ui/Field'
import { EmptyState, PageHeader, Skeleton, Tip } from '@/components/ui/misc'
import { Switch } from '@/components/ui/Switch'
import { cn } from '@/lib/cn'
import { ACTION_LABEL, GROUP_LABEL, clockTime, dayKey, dayLabel, groupOf, lineText, logTime, renderDetail, type LogItem } from '@/pages/logs/logText'
import { CopyButton, copyText } from '@/pages/settings/kit'

const POLL_MS = 4000
const MAX_KEEP = 1000

type Level = 'all' | 'info' | 'warn' | 'error'

const LEVEL_STYLE: Record<string, { badge: string; bar: string; label: string }> = {
  info: { badge: 'border-line bg-surface-3 text-muted', bar: 'bg-line-strong', label: 'INFO' },
  warn: { badge: 'border-soon/30 bg-soon-soft text-soon', bar: 'bg-soon', label: 'WARN' },
  error: { badge: 'border-late/30 bg-late-soft text-late', bar: 'bg-late', label: 'ERROR' },
}
const levelStyle = (l: string) => LEVEL_STYLE[l] || LEVEL_STYLE.info

export default function LogsPage() {
  const { user } = useAuth()
  const [logs, setLogs] = useState<LogItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [live, setLive] = useState(true)
  const [limit, setLimit] = useState(100)
  const [fresh, setFresh] = useState<Set<number>>(new Set())
  const [level, setLevel] = useState<Level>('all')
  const [group, setGroup] = useState('all')
  const [who, setWho] = useState('all')
  const [kw, setKw] = useState('')
  const [lastPoll, setLastPoll] = useState<Date | null>(null)

  const lastId = useRef(0)
  const loadingRef = useRef(false)
  const polling = useRef(false)

  const load = useCallback(async () => {
    loadingRef.current = true
    setLoading(true)
    setError('')
    try {
      const data = await api.get<LogItem[]>('/api/logs', { limit })
      setLogs(data)
      lastId.current = data.length ? data[data.length - 1].id : 0
      setFresh(new Set())
      setLastPoll(new Date())
    } catch (e) {
      setError(e instanceof Error ? e.message : '日志加载失败')
    } finally {
      loadingRef.current = false
      setLoading(false)
    }
  }, [limit])

  useEffect(() => { load() }, [load])

  // 实时模式：每 4 秒取一次比当前最新 id 更新的日志（页面在后台时暂停）
  useEffect(() => {
    if (!live) return
    let stopped = false
    const tick = async () => {
      if (stopped || polling.current || loadingRef.current || document.hidden) return
      polling.current = true
      try {
        const data = await api.get<LogItem[]>('/api/logs', { after: lastId.current, limit: 300 })
        if (stopped) return
        setLastPoll(new Date())
        setError('')
        if (!data.length) return
        setLogs((prev) => {
          const seen = new Set(prev.map((l) => l.id))
          const add = data.filter((d) => !seen.has(d.id))
          return add.length ? [...prev, ...add].sort((x, y) => x.id - y.id).slice(-MAX_KEEP) : prev
        })
        lastId.current = Math.max(lastId.current, data[data.length - 1].id)
        setFresh(new Set(data.map((d) => d.id)))
      } catch { /* 网络抖动时忽略，下一轮再试 */ } finally {
        polling.current = false
      }
    }
    tick()
    const t = window.setInterval(tick, POLL_MS)
    const onVis = () => { if (!document.hidden) tick() }
    document.addEventListener('visibilitychange', onVis)
    return () => { stopped = true; window.clearInterval(t); document.removeEventListener('visibilitychange', onVis) }
  }, [live])

  // 新日志的高亮 2.5 秒后淡出
  useEffect(() => {
    if (!fresh.size) return
    const t = window.setTimeout(() => setFresh(new Set()), 2500)
    return () => window.clearTimeout(t)
  }, [fresh])

  const counts = useMemo(() => {
    const c = { all: logs.length, info: 0, warn: 0, error: 0 }
    for (const l of logs) {
      if (l.level === 'warn') c.warn++
      else if (l.level === 'error') c.error++
      else c.info++
    }
    return c
  }, [logs])
  const groups = useMemo(() => [...new Set(logs.map((l) => groupOf(l.action)))].sort(), [logs])
  const users = useMemo(() => [...new Set(logs.map((l) => l.user).filter((u): u is string => !!u))].sort(), [logs])

  const k = kw.trim().toLowerCase()
  const shown = useMemo(() => {
    const out: LogItem[] = []
    for (let i = logs.length - 1; i >= 0; i--) {
      const l = logs[i]
      const lv = l.level === 'warn' || l.level === 'error' ? l.level : 'info'
      if (level !== 'all' && lv !== level) continue
      if (group !== 'all' && groupOf(l.action) !== group) continue
      if (who !== 'all' && l.user !== who) continue
      if (k && ![l.action, l.detail, l.user, ACTION_LABEL[l.action]].some((v) => (v || '').toLowerCase().includes(k))) continue
      out.push(l)
    }
    return out
  }, [logs, level, group, who, k])

  const days = useMemo(() => {
    const out: { key: string; label: string; items: LogItem[] }[] = []
    for (const l of shown) {
      const key = dayKey(l.created_at)
      const last = out[out.length - 1]
      if (last && last.key === key) last.items.push(l)
      else out.push({ key, label: dayLabel(l.created_at), items: [l] })
    }
    return out
  }, [shown])

  const filtered = level !== 'all' || group !== 'all' || who !== 'all' || !!k
  const clearFilters = () => { setLevel('all'); setGroup('all'); setWho('all'); setKw('') }

  const copyAll = async () => {
    if (!shown.length) return
    const text = [...shown].reverse().map(lineText).join('\n')
    if (await copyText(text)) toast.success(`已复制 ${shown.length} 条日志`)
    else toast.error('复制失败')
  }

  return (
    <div>
      <PageHeader
        title="日志"
        desc={user?.is_admin ? '全站的账号操作、订阅变更、备份和通知测试记录（管理员可见所有用户）' : '你的账号操作、订阅变更和通知测试记录'}
        actions={
          <>
            <label className={cn(
              'flex h-9 cursor-pointer items-center gap-2.5 rounded-[var(--radius-ctl)] border px-3 text-[14px] transition-colors',
              live ? 'border-accent/40 bg-accent-soft text-accent-strong' : 'border-line bg-surface-2 text-muted',
            )}>
              <span className="relative flex size-2">
                {live && <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />}
                <span className={cn('relative inline-flex size-2 rounded-full', live ? 'bg-accent' : 'bg-faint')} />
              </span>
              {live ? '实时' : '已暂停'}
              <Switch checked={live} onChange={setLive} />
            </label>
            <Tip content="重新加载">
              <Button variant="secondary" size="icon" aria-label="重新加载" onClick={load} disabled={loading}>
                <RefreshCw className={cn('size-4', loading && 'animate-spin')} />
              </Button>
            </Tip>
          </>
        }
      />

      <div className="mb-4 flex items-start gap-2.5 rounded-[var(--radius-card)] border border-info/20 bg-info-soft/60 px-3.5 py-2.5 text-[14px] leading-relaxed text-soft">
        <Info className="mt-0.5 size-4 shrink-0 text-info" />
        <span>日志里的文字都可以选中复制。出现的长数字 ID（如 Telegram Chat ID）和微信 OpenID 会<span className="mx-1 rounded border border-info/30 bg-info-soft px-1 font-mono text-[13px] text-info">高亮</span>显示，点一下即可复制。</span>
      </div>

      <Card>
        {/* 筛选栏 */}
        <div className="space-y-3 border-b border-line px-4 py-3 sm:px-5">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'info', 'warn', 'error'] as const).map((lv) => {
              const on = level === lv
              const label = lv === 'all' ? '全部' : lv === 'info' ? '信息' : lv === 'warn' ? '警告' : '错误'
              const icon = lv === 'warn' ? <TriangleAlert className="size-3.5" /> : lv === 'error' ? <AlertCircle className="size-3.5" /> : null
              return (
                <button
                  key={lv}
                  onClick={() => setLevel(lv)}
                  aria-pressed={on}
                  className={cn(
                    'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[14px] transition-colors',
                    on
                      ? lv === 'warn' ? 'border-soon/40 bg-soon-soft text-soon'
                        : lv === 'error' ? 'border-late/40 bg-late-soft text-late'
                          : 'border-line-strong bg-surface-3 text-fg'
                      : 'border-line text-muted hover:border-line-strong hover:text-fg',
                  )}
                >
                  {icon}{label}<span className="num text-[12px] opacity-70">{counts[lv]}</span>
                </button>
              )
            })}
          </div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,1fr)_160px_160px_120px]">
            <div className="relative col-span-2 md:col-span-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
              <Input value={kw} onChange={(e) => setKw(e.target.value)} placeholder="搜索动作、内容或用户" className="pr-8 pl-9" aria-label="搜索日志" />
              {kw && (
                <button onClick={() => setKw('')} aria-label="清除搜索" className="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded text-faint hover:text-fg"><X className="size-3.5" /></button>
              )}
            </div>
            <NativeSelect value={group} onChange={(e) => setGroup(e.target.value)} aria-label="按类型筛选">
              <option value="all">全部类型</option>
              {groups.map((g) => <option key={g} value={g}>{GROUP_LABEL[g] || g}</option>)}
            </NativeSelect>
            {user?.is_admin && users.length > 1 ? (
              <NativeSelect value={who} onChange={(e) => setWho(e.target.value)} aria-label="按用户筛选">
                <option value="all">全部用户</option>
                {users.map((u) => <option key={u} value={u}>@{u}</option>)}
              </NativeSelect>
            ) : (
              <div className="hidden md:block" />
            )}
            <NativeSelect value={String(limit)} onChange={(e) => setLimit(Number(e.target.value))} aria-label="加载条数">
              <option value="100">最近 100 条</option>
              <option value="200">最近 200 条</option>
              <option value="300">最近 300 条</option>
            </NativeSelect>
          </div>
        </div>

        {/* 状态行 */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-[13px] text-faint sm:px-5">
          <span>
            {filtered ? `筛选出 ${shown.length} / ${logs.length} 条` : `共 ${logs.length} 条`}
            {lastPoll && <span className="num"> · {live ? '最近检查' : '加载于'} {lastPoll.toLocaleTimeString('zh-CN', { hour12: false })}</span>}
            {filtered && <button onClick={clearFilters} className="ml-2 text-muted underline-offset-2 hover:text-fg hover:underline">清除筛选</button>}
          </span>
          <Button variant="ghost" size="sm" icon={<ClipboardCopy className="size-3.5" />} onClick={copyAll} disabled={!shown.length}>复制当前列表</Button>
        </div>

        {loading && !logs.length ? (
          <div className="space-y-2 px-4 pb-4 sm:px-5">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : error ? (
          <EmptyState icon={<AlertCircle />} title="日志加载失败" desc={error} action={<Button size="sm" onClick={load}>重试</Button>} />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={<ScrollText />}
            title={filtered ? '没有符合条件的日志' : '还没有日志'}
            desc={filtered ? '换个筛选条件试试' : live ? '新日志出现时会自动显示在最上面' : '打开「实时」后新日志会自动出现'}
            action={filtered ? <Button size="sm" onClick={clearFilters}>清除筛选</Button> : undefined}
          />
        ) : (
          <div className="border-t border-line">
            {days.map((g, gi) => (
              <section key={g.key}>
                {(gi > 0 || g.label !== '今天') && (
                  <div className="sticky top-14 z-[1] flex items-center justify-between border-b border-line bg-surface/95 px-4 py-1.5 text-[13px] backdrop-blur sm:px-5 lg:top-0">
                    <span className="font-medium text-soft">{g.label}</span>
                    <span className="num text-faint">{g.items.length} 条</span>
                  </div>
                )}
                <ol className="font-mono text-[13px]">
                  {g.items.map((l) => <LogRow key={l.id} l={l} fresh={fresh.has(l.id)} kw={k} />)}
                </ol>
              </section>
            ))}
          </div>
        )}
        {logs.length >= MAX_KEEP && (
          <p className="border-t border-line px-5 py-2 text-center text-[13px] text-faint">页面最多保留最近 {MAX_KEEP} 条，更早的日志请刷新后按条数加载</p>
        )}
      </Card>
    </div>
  )
}

function LogRow({ l, fresh, kw }: { l: LogItem; fresh: boolean; kw: string }) {
  const st = levelStyle(l.level)
  return (
    <li
      className={cn(
        'group relative flex flex-col gap-1 border-b border-line/60 py-2 pr-12 pl-4 transition-colors duration-700 sm:flex-row sm:items-start sm:gap-3 sm:pl-5',
        fresh ? 'bg-accent-soft' : 'hover:bg-surface-2/50',
      )}
    >
      <span className={cn('absolute top-0 bottom-0 left-0 w-[3px]', l.level === 'warn' || l.level === 'error' ? st.bar : 'bg-transparent')} aria-hidden />
      <div className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 sm:w-[300px] sm:flex-nowrap">
        <Tip content={logTime(l.created_at)}>
          <span className="num shrink-0 cursor-default text-faint">{clockTime(l.created_at)}</span>
        </Tip>
        <span className={cn('inline-flex h-[18px] w-[46px] shrink-0 items-center justify-center rounded border text-[11.5px] font-semibold tracking-wide', st.badge)}>{st.label}</span>
        <Tip content={ACTION_LABEL[l.action]}>
          <span className={cn('min-w-0 cursor-default truncate', l.level === 'error' ? 'text-late' : l.level === 'warn' ? 'text-soon' : 'text-soft')}>{l.action}</span>
        </Tip>
      </div>
      <div className="min-w-0 flex-1 font-sans text-[14px] leading-relaxed break-all whitespace-pre-wrap text-fg select-text">
        {l.user && <span className="mr-1.5 font-mono text-[13px] text-info">@{l.user}</span>}
        {l.detail ? renderDetail(l.detail, kw) : <span className="text-faint">（无内容）</span>}
      </div>
      <div className="absolute top-1.5 right-2 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
        <CopyButton text={l.detail || lineText(l)} variant="ghost" />
      </div>
    </li>
  )
}
