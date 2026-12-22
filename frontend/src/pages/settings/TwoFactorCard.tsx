import { useQueryClient } from '@tanstack/react-query'
import { Fingerprint, QrCode, ShieldCheck, ShieldOff, Smartphone } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { qk } from '@/api/hooks'
import type { TokenOut } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { Badge } from '@/components/ui/misc'
import { CopyButton, Notice, Panel, PasswordInput, errText } from './kit'

interface SetupData {
  secret: string
  otpauth_url: string
  qr: string
}

const onlyDigits = (v: string) => v.replace(/\D/g, '').slice(0, 6)

export function TwoFactorCard() {
  const { user, acceptSession } = useAuth()
  const qc = useQueryClient()
  const enabled = !!user?.totp_enabled

  const [password, setPassword] = useState('')
  const [setup, setSetup] = useState<SetupData | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [disableOpen, setDisableOpen] = useState(false)

  const afterSession = async (t: TokenOut) => {
    acceptSession(t)
    await qc.invalidateQueries({ queryKey: qk.me })
  }

  const start = async (e: FormEvent) => {
    e.preventDefault()
    if (!password) { toast.error('请先输入登录密码'); return }
    setBusy(true)
    try {
      const d = await api.post<SetupData>('/api/me/2fa/setup', { password, code: '' })
      setSetup(d)
      setCode('')
    } catch (err) {
      toast.error(errText(err))
    } finally {
      setBusy(false)
    }
  }

  const enable = async (e: FormEvent) => {
    e.preventDefault()
    if (code.length !== 6) { toast.error('请输入 6 位验证码'); return }
    setBusy(true)
    try {
      const t = await api.post<TokenOut>('/api/me/2fa/enable', { password, code })
      await afterSession(t)
      setSetup(null); setPassword(''); setCode('')
      toast.success('两步验证已开启，下次登录需要输入验证码')
    } catch (err) {
      toast.error(errText(err))
    } finally {
      setBusy(false)
    }
  }

  const cancel = () => { setSetup(null); setCode('') }

  return (
    <Panel
      icon={<Fingerprint />}
      tone={enabled ? 'ok' : 'default'}
      title="两步验证"
      desc="登录时除了密码，还要输入手机身份验证器里的 6 位动态码，密码泄露也登不进来"
      action={<Badge tone={enabled ? 'ok' : 'muted'} dot>{enabled ? '已开启' : '未开启'}</Badge>}
    >
      {enabled ? (
        <div className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-ok/20 bg-ok-soft/60 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-ok" />
            <div className="text-[14px] leading-relaxed text-soft">
              你的账号已受两步验证保护。换手机前记得先在这里关闭，或把身份验证器里的账号迁移到新手机。
            </div>
          </div>
          <Button variant="danger" icon={<ShieldOff className="size-4" />} onClick={() => setDisableOpen(true)} className="self-start sm:self-auto">
            关闭两步验证
          </Button>
        </div>
      ) : setup ? (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-[auto_minmax(0,1fr)]">
            <Step n={1} title="用身份验证器扫码" icon={<QrCode />}>
              <div className="mx-auto w-fit rounded-[var(--radius-card)] bg-white p-2.5 shadow-[var(--shadow-card)] md:mx-0">
                <img src={setup.qr} alt="两步验证二维码" className="size-40 [image-rendering:pixelated]" />
              </div>
            </Step>
            <div className="space-y-4">
              <Step n={2} title="扫不了码？手动输入密钥" icon={<Smartphone />}>
                <p className="mb-2 text-[13px] text-muted">支持 Google Authenticator、Microsoft Authenticator、1Password、Bitwarden 等，类型选「基于时间」。</p>
                <div className="flex items-center gap-2 rounded-[var(--radius-card)] border border-line bg-bg/60 py-1.5 pr-1.5 pl-3">
                  <code className="min-w-0 flex-1 font-mono text-[14px] tracking-wider break-all text-fg select-all">
                    {setup.secret.replace(/(.{4})/g, '$1 ').trim()}
                  </code>
                  <CopyButton text={setup.secret} variant="ghost" toastText="密钥已复制" />
                </div>
              </Step>
              <Step n={3} title="输入 App 显示的 6 位验证码">
                <form onSubmit={enable} className="flex flex-wrap gap-2">
                  <Input
                    value={code}
                    onChange={(e) => setCode(onlyDigits(e.target.value))}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="000000"
                    autoFocus
                    aria-label="验证码"
                    className="h-10 w-40 flex-1 text-center font-mono text-[17px] tracking-[0.35em] sm:flex-none"
                  />
                  <Button type="submit" variant="primary" size="lg" loading={busy} disabled={code.length !== 6}>确认开启</Button>
                  <Button variant="ghost" size="lg" onClick={cancel} disabled={busy}>取消</Button>
                </form>
              </Step>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={start} className="space-y-3">
          <Notice tone="muted" icon={<Smartphone />}>
            先在手机上装一个身份验证器 App。点「开始设置」后会显示二维码，扫码并输入验证码即可开启。
          </Notice>
          <input type="text" name="username" autoComplete="username" value={user?.username ?? ''} readOnly hidden />
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <Field label="登录密码" hint="确认是你本人操作" className="sm:w-72" htmlFor="tfa-pwd">
              <PasswordInput id="tfa-pwd" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            </Field>
            <Button type="submit" variant="primary" loading={busy} disabled={!password} className="sm:mb-[26px]">开始设置</Button>
          </div>
        </form>
      )}

      <DisableDialog open={disableOpen} onOpenChange={setDisableOpen} onDone={afterSession} />
    </Panel>
  )
}

function Step({ n, title, icon, children }: { n: number; title: ReactNode; icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-2.5 flex items-center gap-2 text-[14px] font-medium text-fg">
        <span className="num grid size-5 place-items-center rounded-full bg-accent-soft text-[12px] font-semibold text-accent-strong">{n}</span>
        {title}
        {icon && <span className="text-faint [&>svg]:size-3.5">{icon}</span>}
      </div>
      {children}
    </div>
  )
}

function DisableDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; onDone: (t: TokenOut) => Promise<void> }) {
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  const close = (v: boolean) => {
    onOpenChange(v)
    if (!v) { setPassword(''); setCode('') }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const t = await api.post<TokenOut>('/api/me/2fa/disable', { password, code })
      await onDone(t)
      close(false)
      toast.success('两步验证已关闭')
    } catch (err) {
      toast.error(errText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={close}
      size="sm"
      title="关闭两步验证"
      desc="关闭后只凭密码就能登录，账号安全性会降低。"
      footer={
        <>
          <Button variant="ghost" onClick={() => close(false)}>取消</Button>
          <Button variant="danger" type="submit" form="tfa-disable" loading={busy} disabled={!password || code.length !== 6}>确认关闭</Button>
        </>
      }
    >
      <form id="tfa-disable" onSubmit={submit} className="space-y-4">
        <Field label="登录密码" htmlFor="tfa-off-pwd">
          <PasswordInput id="tfa-off-pwd" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus />
        </Field>
        <Field label="当前验证码" hint="打开身份验证器 App，输入 6 位数字" htmlFor="tfa-off-code">
          <Input
            id="tfa-off-code"
            value={code}
            onChange={(e) => setCode(onlyDigits(e.target.value))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000000"
            className="font-mono tracking-[0.3em]"
          />
        </Field>
      </form>
    </Dialog>
  )
}
