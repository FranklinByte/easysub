import { useQueryClient } from '@tanstack/react-query'
import { KeyRound, ShieldAlert, UserRound } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { qk } from '@/api/hooks'
import type { TokenOut, User } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { Badge } from '@/components/ui/misc'
import { ApiTokensCard } from './ApiTokensCard'
import { Notice, Panel, PasswordInput, errText } from './kit'
import { TwoFactorCard } from './TwoFactorCard'

export function AccountSection() {
  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-2">
        <ProfileCard />
        <PasswordCard />
      </div>
      <TwoFactorCard />
      <ApiTokensCard />
    </div>
  )
}

function ProfileCard() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const [username, setUsername] = useState(user?.username ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (user) { setUsername(user.username); setEmail(user.email) }
  }, [user?.username, user?.email])

  if (!user) return null
  const u = username.trim()
  const m = email.trim()
  const dirty = u !== user.username || m !== user.email

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!u) { toast.error('用户名不能为空'); return }
    if (!m) { toast.error('邮箱不能为空'); return }
    const body: { username?: string; email?: string } = {}
    if (u !== user.username) body.username = u
    if (m !== user.email) body.email = m
    setBusy(true)
    try {
      const next = await api.patch<User>('/api/me/account', body)
      qc.setQueryData(qk.me, next)
      toast.success('账号信息已更新')
    } catch (err) {
      toast.error(errText(err, '保存失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel icon={<UserRound />} title="个人资料" desc="用户名用于登录，邮箱用于找回密码和接收邮件提醒">
      <div className="mb-5 flex items-center gap-3.5 rounded-[var(--radius-card)] border border-line bg-surface-2/60 p-3.5">
        <div className="grid size-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-accent/30 to-info/20 text-[18px] font-semibold text-fg">
          {user.username.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0">
          <div className="truncate text-[15px] font-medium text-fg">{user.username}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <Badge tone={user.is_admin ? 'accent' : 'default'}>{user.is_admin ? '管理员' : '成员'}</Badge>
            <Badge tone={user.totp_enabled ? 'ok' : 'muted'} dot>{user.totp_enabled ? '已开启两步验证' : '未开启两步验证'}</Badge>
          </div>
        </div>
      </div>
      <form onSubmit={save} className="space-y-4">
        <Field label="用户名" htmlFor="acc-username">
          <Input id="acc-username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" maxLength={64} />
        </Field>
        <Field label="邮箱" htmlFor="acc-email">
          <Input id="acc-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </Field>
        <div className="flex items-center justify-end gap-2">
          {dirty && <Button variant="ghost" onClick={() => { setUsername(user.username); setEmail(user.email) }}>还原</Button>}
          <Button type="submit" variant="primary" loading={busy} disabled={!dirty}>保存资料</Button>
        </div>
      </form>
    </Panel>
  )
}

function PasswordCard() {
  const { user, acceptSession } = useAuth()
  const qc = useQueryClient()
  const [oldPwd, setOldPwd] = useState('')
  const [newPwd, setNewPwd] = useState('')
  const [confirmPwd, setConfirmPwd] = useState('')
  const [busy, setBusy] = useState(false)

  const tooShort = newPwd.length > 0 && newPwd.length < 6
  const mismatch = confirmPwd.length > 0 && confirmPwd !== newPwd
  const canSubmit = !!oldPwd && newPwd.length >= 6 && confirmPwd === newPwd

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    if (newPwd === oldPwd) { toast.error('新密码不能和原密码相同'); return }
    setBusy(true)
    try {
      const t = await api.post<TokenOut>('/api/me/password', { old_password: oldPwd, new_password: newPwd })
      acceptSession(t)
      await qc.invalidateQueries({ queryKey: qk.me })
      setOldPwd(''); setNewPwd(''); setConfirmPwd('')
      toast.success('密码已修改，其他设备上的登录已失效')
    } catch (err) {
      toast.error(errText(err, '修改失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel icon={<KeyRound />} title="修改密码" desc="修改后，其他设备和浏览器需要用新密码重新登录">
      {user?.insecure_default_password && (
        <Notice tone="late" icon={<ShieldAlert />} title="还在用默认密码" className="mb-4">
          默认密码谁都知道，请马上换一个只有你知道的密码。
        </Notice>
      )}
      <form onSubmit={submit} className="space-y-4">
        {/* 让密码管理器知道是哪个账号 */}
        <input type="text" name="username" autoComplete="username" value={user?.username ?? ''} readOnly hidden />
        <Field label="原密码" htmlFor="pwd-old">
          <PasswordInput id="pwd-old" value={oldPwd} onChange={(e) => setOldPwd(e.target.value)} autoComplete="current-password" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="新密码" htmlFor="pwd-new" error={tooShort ? '至少 6 位' : undefined} hint="至少 6 位">
            <PasswordInput id="pwd-new" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} autoComplete="new-password" invalid={tooShort} />
          </Field>
          <Field label="确认新密码" htmlFor="pwd-confirm" error={mismatch ? '两次输入不一致' : undefined}>
            <PasswordInput id="pwd-confirm" value={confirmPwd} onChange={(e) => setConfirmPwd(e.target.value)} autoComplete="new-password" invalid={mismatch} />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button type="submit" variant="primary" loading={busy} disabled={!canSubmit}>修改密码</Button>
        </div>
      </form>
    </Panel>
  )
}
