import { AlertCircle, CheckCircle2, KeyRound, Lock, Mail, User as UserIcon } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { ApiError, api } from '@/api/client'
import { useAuth } from '@/auth/AuthContext'
import { Logo } from '@/components/layout/AppShell'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { Tabs } from '@/components/ui/misc'

type Step = 'form' | 'verify' | 'pending' | 'forgot' | 'reset'

function IconInput({ icon, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { icon: ReactNode }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint [&>svg]:size-4">{icon}</span>
      <Input className="h-10 pl-9" {...rest} />
    </div>
  )
}

export default function LoginPage() {
  const { login, register, loggedIn } = useAuth()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const next = params.get('next') || '/dashboard'

  const [mode, setMode] = useState<'login' | 'register'>(params.get('mode') === 'register' ? 'register' : 'login')
  const [step, setStep] = useState<Step>('form')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [otp, setOtp] = useState('')
  const [need2fa, setNeed2fa] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  if (loggedIn) return <Navigate to={next} replace />

  const reset = () => { setError(''); setInfo('') }
  const backToLogin = (msg = '') => {
    setStep('form'); setMode('login'); setCode(''); setOtp(''); setNeed2fa(false); setError(''); setInfo(msg)
  }
  const run = async (fn: () => Promise<void>) => {
    reset(); setBusy(true)
    try { await fn() } catch (e) { setError(e instanceof Error ? e.message : '出错了') } finally { setBusy(false) }
  }

  const loginThenGo = async () => {
    await login(username.trim(), password, otp.trim() || undefined)
    nav(next, { replace: true })
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    reset(); setBusy(true)
    ;(async () => {
      try {
        if (mode === 'login') {
          await loginThenGo()
        } else {
          const r = await register(username.trim(), email.trim(), password)
          if (r.status === 'verify') setStep('verify')
          else if (r.status === 'pending') { setStep('pending'); setInfo(r.message || '注册成功，等待管理员审核') }
          else {
            try { await loginThenGo() } catch { backToLogin('注册成功，请登录') }
          }
        }
      } catch (err) {
        if (err instanceof ApiError && err.code === 'EMAIL_VERIFICATION_REQUIRED') {
          const d = err.detail as { email?: string }
          if (d?.email) setEmail(d.email)
          setStep('verify')
        } else if (err instanceof ApiError && err.needsOtp) {
          setNeed2fa(true)
          if (otp) setError(err.message)
        } else {
          setError(err instanceof Error ? err.message : '登录失败')
        }
      } finally {
        setBusy(false)
      }
    })()
  }

  const verify = (e: FormEvent) => {
    e.preventDefault()
    run(async () => {
      const r = await api.post<{ status?: string; message?: string } | null>('/api/auth/verify-email', { email: email.trim(), code: code.trim() })
      if (r?.status === 'pending') { setStep('pending'); setInfo(r.message || '邮箱已验证，等待管理员审核') }
      else {
        try { await loginThenGo() } catch { backToLogin('邮箱已验证，请登录') }
      }
    })
  }

  const forgot = (e: FormEvent) => {
    e.preventDefault()
    run(async () => {
      const r = await api.post<{ message?: string }>('/api/auth/forgot', { email: email.trim() })
      setInfo(r?.message || '如果邮箱存在，验证码已发送')
      setStep('reset')
    })
  }

  const doReset = (e: FormEvent) => {
    e.preventDefault()
    run(async () => {
      await api.post('/api/auth/reset', { email: email.trim(), code: code.trim(), new_password: password })
      backToLogin('密码已重置，请用新密码登录')
    })
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      {/* 左侧品牌区 */}
      <div className="relative hidden overflow-hidden border-r border-line bg-surface/40 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(700px_400px_at_20%_10%,rgb(16_185_129/0.16),transparent_60%),radial-gradient(600px_400px_at_90%_90%,rgb(96_165_250/0.10),transparent_60%)]" />
        <Logo className="relative" />
        <div className="relative max-w-md">
          <h1 className="text-[34px] leading-tight font-semibold tracking-tight text-fg">
            该续费的，<br /><span className="text-accent-strong">一个都不漏。</span>
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-muted">VPS、会员、域名、保号卡统一管理。到期前按你设好的天数提醒，支持 Telegram、企业微信、邮件等多种渠道，数据都在你自己的服务器上。</p>
          <div className="mt-10 space-y-3">
            {[
              { name: 'VPS · 东京', d: '3 天后', tone: 'text-soon', w: '88%', bar: 'bg-soon' },
              { name: '流媒体会员', d: '21 天后', tone: 'text-ok', w: '35%', bar: 'bg-ok' },
              { name: '域名续费', d: '已过期 2 天', tone: 'text-late', w: '100%', bar: 'bg-late' },
            ].map((r) => (
              <div key={r.name} className="rounded-xl border border-line bg-surface/80 px-4 py-3">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="text-soft">{r.name}</span>
                  <span className={r.tone}>{r.d}</span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-surface-3"><div className={`h-full rounded-full ${r.bar}`} style={{ width: r.w }} /></div>
              </div>
            ))}
          </div>
        </div>
        <div className="relative text-[12px] text-faint">自托管 · 数据只存在你的服务器</div>
      </div>

      {/* 右侧表单 */}
      <div className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-[380px]">
          <Logo className="mb-8 lg:hidden" />
          {step === 'form' && (
            <>
              <h2 className="text-[22px] font-semibold text-fg">{mode === 'login' ? '欢迎回来' : '创建账号'}</h2>
              <p className="mt-1 mb-6 text-[13px] text-muted">{mode === 'login' ? '登录后查看最近要续费的项目' : '第一个注册的账号会成为管理员'}</p>
              <Tabs value={mode} onChange={(v) => { setMode(v as 'login' | 'register'); reset(); setNeed2fa(false) }} className="mb-5 w-full [&>button]:flex-1 [&>button]:justify-center"
                items={[{ value: 'login', label: '登录' }, { value: 'register', label: '注册' }]} />
              <form onSubmit={submit} className="space-y-4">
                <Field label="用户名"><IconInput icon={<UserIcon />} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required autoFocus /></Field>
                {mode === 'register' && (
                  <Field label="邮箱"><IconInput icon={<Mail />} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></Field>
                )}
                <Field label="密码">
                  <IconInput icon={<Lock />} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required />
                </Field>
                {mode === 'login' && need2fa && (
                  <Field label="两步验证码" hint="打开身份验证器 App，输入 6 位数字">
                    <IconInput icon={<KeyRound />} inputMode="numeric" value={otp} onChange={(e) => setOtp(e.target.value)} autoComplete="one-time-code" autoFocus required />
                  </Field>
                )}
                <Messages error={error} info={info} />
                <Button type="submit" variant="primary" size="lg" className="w-full justify-center" loading={busy}>
                  {mode === 'login' ? '登录' : '注册'}
                </Button>
              </form>
              {mode === 'login' && (
                <button className="mt-4 text-[13px] text-muted hover:text-fg" onClick={() => { reset(); setStep('forgot') }}>忘记密码？</button>
              )}
            </>
          )}

          {step === 'verify' && (
            <form onSubmit={verify} className="space-y-4">
              <h2 className="text-[20px] font-semibold text-fg">验证邮箱</h2>
              <p className="text-[13px] text-muted">验证码已发送到 <span className="text-soft">{email}</span></p>
              <Field label="验证码"><Input className="h-10" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" required autoFocus /></Field>
              <Messages error={error} info={info} />
              <Button type="submit" variant="primary" size="lg" className="w-full justify-center" loading={busy}>验证</Button>
              <div className="flex justify-between text-[13px]">
                <button type="button" className="text-muted hover:text-fg" onClick={() => run(async () => { await api.post('/api/auth/resend-verification', { email, code: '' }); setInfo('验证码已重新发送') })}>重新发送</button>
                <button type="button" className="text-muted hover:text-fg" onClick={() => backToLogin()}>返回登录</button>
              </div>
            </form>
          )}

          {step === 'pending' && (
            <div className="space-y-4 text-center">
              <CheckCircle2 className="mx-auto size-12 text-accent" />
              <h2 className="text-[20px] font-semibold text-fg">已提交注册</h2>
              <p className="text-[13px] text-muted">{info || '等待管理员审核通过后即可登录'}</p>
              <Button variant="secondary" onClick={() => backToLogin()}>返回登录</Button>
            </div>
          )}

          {step === 'forgot' && (
            <form onSubmit={forgot} className="space-y-4">
              <h2 className="text-[20px] font-semibold text-fg">找回密码</h2>
              <p className="text-[13px] text-muted">输入注册邮箱，我们会发送验证码。需要管理员先配置好邮件服务。</p>
              <Field label="邮箱"><IconInput icon={<Mail />} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></Field>
              <Messages error={error} info={info} />
              <Button type="submit" variant="primary" size="lg" className="w-full justify-center" loading={busy}>发送验证码</Button>
              <button type="button" className="text-[13px] text-muted hover:text-fg" onClick={() => backToLogin()}>返回登录</button>
            </form>
          )}

          {step === 'reset' && (
            <form onSubmit={doReset} className="space-y-4">
              <h2 className="text-[20px] font-semibold text-fg">设置新密码</h2>
              <Field label="邮箱验证码"><Input className="h-10" value={code} onChange={(e) => setCode(e.target.value)} required autoFocus /></Field>
              <Field label="新密码"><IconInput icon={<Lock />} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required /></Field>
              <Messages error={error} info={info} />
              <Button type="submit" variant="primary" size="lg" className="w-full justify-center" loading={busy}>重置密码</Button>
              <button type="button" className="text-[13px] text-muted hover:text-fg" onClick={() => backToLogin()}>返回登录</button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

function Messages({ error, info }: { error: string; info: string }) {
  if (error) return <p className="flex items-start gap-2 rounded-lg border border-late/25 bg-late-soft px-3 py-2 text-[13px] text-late"><AlertCircle className="mt-0.5 size-4 shrink-0" />{error}</p>
  if (info) return <p className="flex items-start gap-2 rounded-lg border border-accent/25 bg-accent-soft px-3 py-2 text-[13px] text-accent-strong"><CheckCircle2 className="mt-0.5 size-4 shrink-0" />{info}</p>
  return null
}
