import { AlertCircle, CheckCircle2, KeyRound, Lock, Mail, User as UserIcon } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { ApiError, api } from '@/api/client'
import { useSetupStatus } from '@/api/hooks'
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
      <Input className="h-11 pl-9" {...rest} />
    </div>
  )
}

export default function LoginPage() {
  const { login, register, loggedIn } = useAuth()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const next = params.get('next') || '/dashboard'

  const [picked, setMode] = useState<'login' | 'register'>(params.get('mode') === 'register' ? 'register' : 'login')
  // 已有账号后默认不开放注册，就不显示注册入口
  const canRegister = useSetupStatus().data?.registration_open ?? false
  const mode = canRegister ? picked : 'login'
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
      {/* 左侧站牌：一张示例时刻表 */}
      <div className="sign relative hidden overflow-hidden lg:flex lg:flex-col lg:p-14">
        <Logo />
        <div className="mt-auto max-w-[520px]" aria-hidden>
          {[
            ['12', '1月 周二', '付', '母号续费', '−¥240'],
            ['12', '1月 周二', '收', '4 人车费', '+¥320'],
            ['18', '1月 周一', '保', '英国手机卡，发 1 条短信', ''],
          ].map(([d, m, k, t, v], i) => (
            <div key={i} className="grid grid-cols-[84px_26px_1fr_auto] items-center gap-x-4">
              <div className="py-4 text-right"><div className="num text-[56px] leading-[0.9] font-semibold">{d}</div><div className="text-[14px] text-muted">{m}</div></div>
              <div className="relative self-stretch"><span className="absolute inset-y-0 left-1/2 w-[4px] -translate-x-1/2 bg-white/45" /><span className={`absolute top-1/2 left-1/2 size-[22px] -translate-1/2 rounded-full border-[5px] border-fg ${i === 0 ? 'bg-now' : 'bg-sign'}`} /></div>
              <div className="flex items-center gap-3 text-[19px] font-semibold"><span className="grid size-8 place-items-center rounded-full bg-accent text-[15px] font-bold text-on-accent">{k}</span>{t}</div>
              <div className="num text-[24px] font-semibold">{v}</div>
            </div>
          ))}
        </div>
        <h1 className="mt-12 mb-auto text-[46px] leading-[1.15] font-bold">哪天付谁、收谁、<br />保哪张卡，排好了</h1>
      </div>

      {/* 右侧表单 */}
      <div className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-[380px]">
          <Logo className="mb-8 lg:hidden" />
          {step === 'form' && (
            <>
              <h2 className="mb-5 text-[30px] font-bold text-fg">{mode === 'login' ? '登录' : '创建账号'}</h2>
              {canRegister && <Tabs value={mode} onChange={(v) => { setMode(v as 'login' | 'register'); reset(); setNeed2fa(false) }} className="mb-5 w-full [&>button]:flex-1 [&>button]:justify-center"
                items={[{ value: 'login', label: '登录' }, { value: 'register', label: '注册' }]} />}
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
                <button className="mt-4 text-[14px] text-muted hover:text-fg" onClick={() => { reset(); setStep('forgot') }}>忘记密码？</button>
              )}
            </>
          )}

          {step === 'verify' && (
            <form onSubmit={verify} className="space-y-4">
              <h2 className="text-[20px] font-semibold text-fg">验证邮箱</h2>
              <p className="text-[14px] text-muted">验证码已发送到 <span className="text-soft">{email}</span></p>
              <Field label="验证码"><Input className="h-10" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" required autoFocus /></Field>
              <Messages error={error} info={info} />
              <Button type="submit" variant="primary" size="lg" className="w-full justify-center" loading={busy}>验证</Button>
              <div className="flex justify-between text-[14px]">
                <button type="button" className="text-muted hover:text-fg" onClick={() => run(async () => { await api.post('/api/auth/resend-verification', { email, code: '' }); setInfo('验证码已重新发送') })}>重新发送</button>
                <button type="button" className="text-muted hover:text-fg" onClick={() => backToLogin()}>返回登录</button>
              </div>
            </form>
          )}

          {step === 'pending' && (
            <div className="space-y-4 text-center">
              <CheckCircle2 className="mx-auto size-12 text-accent" />
              <h2 className="text-[20px] font-semibold text-fg">已提交注册</h2>
              <p className="text-[14px] text-muted">{info || '等待管理员审核通过后即可登录'}</p>
              <Button variant="secondary" onClick={() => backToLogin()}>返回登录</Button>
            </div>
          )}

          {step === 'forgot' && (
            <form onSubmit={forgot} className="space-y-4">
              <h2 className="text-[20px] font-semibold text-fg">找回密码</h2>
              <p className="text-[14px] text-muted">输入注册邮箱，我们会发送验证码。需要管理员先配置好邮件服务。</p>
              <Field label="邮箱"><IconInput icon={<Mail />} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></Field>
              <Messages error={error} info={info} />
              <Button type="submit" variant="primary" size="lg" className="w-full justify-center" loading={busy}>发送验证码</Button>
              <button type="button" className="text-[14px] text-muted hover:text-fg" onClick={() => backToLogin()}>返回登录</button>
            </form>
          )}

          {step === 'reset' && (
            <form onSubmit={doReset} className="space-y-4">
              <h2 className="text-[20px] font-semibold text-fg">设置新密码</h2>
              <Field label="邮箱验证码"><Input className="h-10" value={code} onChange={(e) => setCode(e.target.value)} required autoFocus /></Field>
              <Field label="新密码"><IconInput icon={<Lock />} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required /></Field>
              <Messages error={error} info={info} />
              <Button type="submit" variant="primary" size="lg" className="w-full justify-center" loading={busy}>重置密码</Button>
              <button type="button" className="text-[14px] text-muted hover:text-fg" onClick={() => backToLogin()}>返回登录</button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

function Messages({ error, info }: { error: string; info: string }) {
  if (error) return <p className="flex items-start gap-2 rounded-lg border border-late/25 bg-late-soft px-3 py-2 text-[14px] text-late"><AlertCircle className="mt-0.5 size-4 shrink-0" />{error}</p>
  if (info) return <p className="flex items-start gap-2 rounded-lg border border-accent/25 bg-accent-soft px-3 py-2 text-[14px] text-accent-strong"><CheckCircle2 className="mt-0.5 size-4 shrink-0" />{info}</p>
  return null
}
