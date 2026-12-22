import { AlertCircle, CheckCircle2, Database, HardDrive, Info, Loader2, PlugZap, RefreshCw, Server, WifiOff } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { ApiError, api } from '@/api/client'
import { Logo } from '@/components/layout/AppShell'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { Badge } from '@/components/ui/misc'
import { cn } from '@/lib/cn'

type Engine = 'sqlite' | 'mysql'
type Phase = 'checking' | 'wizard' | 'offline' | 'configured'

interface SetupStatus {
  configured: boolean
  config_present: boolean
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const SQLITE_PATH = 'data/easysub.db'

export default function SetupPage() {
  const nav = useNavigate()
  const [phase, setPhase] = useState<Phase>('checking')
  const [engine, setEngine] = useState<Engine>('sqlite')
  const [mysql, setMysql] = useState({ host: '', port: '3306', user: '', password: '', database: 'easysub' })
  const [tested, setTested] = useState(false)
  const [busy, setBusy] = useState<'test' | 'save' | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [done, setDone] = useState(false)

  // 和旧版路由守卫一致：磁盘上已有配置但数据库暂时连不上时，后端会自愈重连，稍等重试几次
  const check = useCallback(async () => {
    setPhase('checking')
    for (let i = 0; i < 3; i++) {
      try {
        const s = await api.get<SetupStatus>('/api/setup/status')
        if (s.configured) { setPhase('configured'); return }
        if (!s.config_present) { setPhase('wizard'); return }
      } catch { /* 后端暂不可达，稍后重试 */ }
      await sleep(1200)
    }
    setPhase('offline')
  }, [])

  useEffect(() => { check() }, [check])

  const payload = () =>
    engine === 'sqlite'
      ? { engine: 'sqlite', path: SQLITE_PATH }
      : { engine: 'mysql', host: mysql.host.trim(), port: Number(mysql.port) || 3306, user: mysql.user.trim(), password: mysql.password, database: mysql.database.trim() }

  const mysqlReady = !!mysql.host.trim() && !!mysql.user.trim() && !!mysql.database.trim() && Number(mysql.port) > 0
  const formReady = engine === 'sqlite' || mysqlReady

  const handleErr = (e: unknown, prefix = '') => {
    if (e instanceof ApiError && e.status === 503) { setPhase('offline'); return }
    if (e instanceof ApiError && e.status === 400 && /已完成数据库配置/.test(e.message)) { setPhase('configured'); return }
    setMsg({ ok: false, text: prefix + (e instanceof Error ? e.message : '请求失败') })
  }

  const test = async () => {
    setBusy('test'); setMsg(null); setTested(false)
    try {
      const r = await api.post<{ ok: boolean; message?: string }>('/api/setup/test', payload())
      setTested(true)
      setMsg({ ok: true, text: `连接成功${r.message ? `：${r.message}` : ''}` })
    } catch (e) {
      handleErr(e)
    } finally {
      setBusy(null)
    }
  }

  const save = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!tested) { test(); return }
    setBusy('save'); setMsg(null)
    try {
      const r = await api.post<{ ok: boolean; message?: string }>('/api/setup/save', payload())
      setDone(true)
      setMsg({ ok: true, text: r.message || '数据库已配置并初始化完成' })
      setTimeout(() => nav('/login?mode=register', { replace: true }), 1200)
    } catch (err) {
      handleErr(err)
      setBusy(null)
    }
  }

  const change = (fn: () => void) => { fn(); setTested(false); setMsg(null) }

  if (phase === 'configured') return <Navigate to="/login" replace />

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-accent/10 via-transparent to-transparent" />
      <div className="relative w-full max-w-[480px]">
        <Logo className="mb-6 justify-center" />

        {phase === 'checking' && (
          <Card className="flex flex-col items-center gap-3 px-6 py-12 text-center">
            <Loader2 className="size-7 animate-spin text-accent" />
            <p className="text-[14px] text-muted">正在检查数据库状态…</p>
          </Card>
        )}

        {phase === 'offline' && (
          <Card className="px-6 py-10 text-center">
            <div className="mx-auto mb-4 grid size-12 place-items-center rounded-[var(--radius-card)] bg-soon-soft text-soon"><WifiOff className="size-6" /></div>
            <h1 className="text-[20px] font-semibold text-fg" role="alert">数据库暂时无法连接</h1>
            <p className="mx-auto mt-2 max-w-sm text-[14px] leading-relaxed text-muted">
              服务器已经有数据库配置，但现在连不上（例如 MySQL 还在启动）。后端会自动重连，稍等片刻再试；如果一直这样，请检查数据库服务和日志。
            </p>
            <Button variant="primary" className="mt-6" icon={<RefreshCw className="size-4" />} onClick={check}>重试</Button>
          </Card>
        )}

        {phase === 'wizard' && (
          <Card className="overflow-hidden">
            <div className="border-b border-line px-6 pt-6 pb-5">
              <h1 className="text-[20px] font-semibold text-fg">数据库安装向导</h1>
              <p className="mt-1 text-[14px] text-muted">第一次使用，先选一个存放数据的数据库。配置完成后去注册账号，第一个注册的账号会成为管理员。</p>
              <Steps current={done ? 3 : tested ? 2 : 1} />
            </div>

            <form onSubmit={save} className="space-y-5 px-6 py-5">
              <div role="radiogroup" aria-label="数据库类型" className="grid gap-2.5 sm:grid-cols-2">
                <EngineCard
                  active={engine === 'sqlite'}
                  onClick={() => change(() => setEngine('sqlite'))}
                  icon={<HardDrive />}
                  title="SQLite"
                  badge={<Badge tone="accent">推荐</Badge>}
                  desc="免安装，数据就是一个文件，适合个人和家庭"
                />
                <EngineCard
                  active={engine === 'mysql'}
                  onClick={() => change(() => setEngine('mysql'))}
                  icon={<Server />}
                  title="MySQL"
                  desc="已有 MySQL 服务，或需要多实例共用"
                />
              </div>

              {engine === 'sqlite' ? (
                <div className="flex items-start gap-2.5 rounded-[var(--radius-card)] border border-line bg-surface-2/60 px-3.5 py-3 text-[14px] leading-relaxed text-soft">
                  <Database className="mt-0.5 size-4 shrink-0 text-faint" />
                  <span>数据会保存在服务器的 <code className="font-mono text-[13px] text-fg">{SQLITE_PATH}</code>。用 Docker 部署时请确认 <code className="font-mono text-[13px] text-fg">data</code> 目录已挂载到宿主机，否则重建容器会丢数据。</span>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-3">
                    <Field label="主机地址" htmlFor="st-host">
                      <Input id="st-host" value={mysql.host} onChange={(e) => change(() => setMysql({ ...mysql, host: e.target.value }))} placeholder="db 或 192.168.1.10" autoComplete="off" />
                    </Field>
                    <Field label="端口" htmlFor="st-port">
                      <Input id="st-port" value={mysql.port} onChange={(e) => change(() => setMysql({ ...mysql, port: e.target.value.replace(/\D/g, '') }))} inputMode="numeric" className="num" />
                    </Field>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="用户名" htmlFor="st-user">
                      <Input id="st-user" value={mysql.user} onChange={(e) => change(() => setMysql({ ...mysql, user: e.target.value }))} autoComplete="off" />
                    </Field>
                    <Field label="密码" htmlFor="st-pwd">
                      <Input id="st-pwd" type="password" value={mysql.password} onChange={(e) => change(() => setMysql({ ...mysql, password: e.target.value }))} autoComplete="new-password" />
                    </Field>
                  </div>
                  <Field label="数据库名" htmlFor="st-db" hint="需要提前建好空数据库，表会自动创建">
                    <Input id="st-db" value={mysql.database} onChange={(e) => change(() => setMysql({ ...mysql, database: e.target.value }))} autoComplete="off" />
                  </Field>
                  <div className="flex items-start gap-2.5 rounded-[var(--radius-card)] border border-info/20 bg-info-soft/60 px-3.5 py-3 text-[14px] leading-relaxed text-soft">
                    <Info className="mt-0.5 size-4 shrink-0 text-info" />
                    <span>数据库也在 Docker Compose 里时，主机填服务名（如 <code className="font-mono text-[13px] text-fg">db</code>）；否则填 NAS 或服务器的局域网 IP。</span>
                  </div>
                </div>
              )}

              {msg && (
                <p
                  role="status"
                  className={cn(
                    'flex items-start gap-2 rounded-lg border px-3 py-2 text-[14px] break-words',
                    msg.ok ? 'border-accent/25 bg-accent-soft text-accent-strong' : 'border-late/25 bg-late-soft text-late',
                  )}
                >
                  {msg.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <AlertCircle className="mt-0.5 size-4 shrink-0" />}
                  <span className="min-w-0">{msg.text}{done && '，正在跳转到注册页…'}</span>
                </p>
              )}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button variant="secondary" size="lg" className="justify-center" icon={<PlugZap className="size-4" />} loading={busy === 'test'} disabled={!!busy || done || !formReady} onClick={test}>
                  测试连接
                </Button>
                <Button type="submit" variant="primary" size="lg" className="justify-center" loading={busy === 'save'} disabled={!!busy || done || !tested}>
                  保存并初始化
                </Button>
              </div>
              {!tested && !msg && <p className="text-center text-[13px] text-faint sm:text-right">先测试连接，成功后才能保存</p>}
            </form>
          </Card>
        )}

        <p className="mt-6 text-center text-[13px] text-faint">自托管 · 数据只存在你的服务器</p>
      </div>
    </div>
  )
}

function Steps({ current }: { current: number }) {
  const items = ['选择数据库', '测试连接', '初始化']
  return (
    <ol className="mt-5 flex items-center gap-2">
      {items.map((t, i) => {
        const n = i + 1
        const state = n < current ? 'done' : n === current ? 'active' : 'todo'
        return (
          <li key={t} className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className={cn(
                'num grid size-6 shrink-0 place-items-center rounded-full border text-[13px] font-semibold',
                state === 'done' && 'border-accent bg-accent text-on-accent',
                state === 'active' && 'border-accent text-accent-strong',
                state === 'todo' && 'border-line-strong text-faint',
              )}
            >
              {state === 'done' ? <CheckCircle2 className="size-3.5" /> : n}
            </span>
            <span className={cn('truncate text-[13px]', state === 'todo' ? 'text-faint' : 'text-soft')}>{t}</span>
            {n < items.length && <span className={cn('h-px min-w-3 flex-1', n < current ? 'bg-accent/60' : 'bg-line')} />}
          </li>
        )
      })}
    </ol>
  )
}

function EngineCard({ active, onClick, icon, title, badge, desc }: {
  active: boolean
  onClick: () => void
  icon: ReactNode
  title: string
  badge?: ReactNode
  desc: string
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        'flex items-start gap-3 rounded-[var(--radius-card)] border p-3.5 text-left transition-colors',
        active ? 'border-accent/60 bg-accent-soft ring-1 ring-accent/30' : 'border-line bg-surface-2/50 hover:border-line-strong',
      )}
    >
      <div className={cn('grid size-9 shrink-0 place-items-center rounded-lg [&>svg]:size-[18px]', active ? 'bg-accent text-on-accent' : 'bg-surface-3 text-soft')}>{icon}</div>
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-sm font-medium text-fg">{title}{badge}</div>
        <div className="mt-0.5 text-[13px] leading-relaxed text-muted">{desc}</div>
      </div>
    </button>
  )
}
