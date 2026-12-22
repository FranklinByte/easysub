import { useQueryClient } from '@tanstack/react-query'
import { Wand2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import type { AdminUser } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { SwitchRow } from '@/components/ui/Switch'
import { CopyButton, PasswordInput, errText, randomPassword } from '@/pages/settings/kit'

export const USERS_KEY = ['admin', 'users']

function PasswordWithTools({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex gap-2">
      <div className="min-w-0 flex-1">
        <PasswordInput id={id} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="new-password" />
      </div>
      <Button variant="secondary" icon={<Wand2 className="size-4" />} onClick={() => onChange(randomPassword())} aria-label="随机生成密码">
        <span className="hidden sm:inline">随机</span>
      </Button>
      {value && <CopyButton text={value} variant="secondary" size="icon" toastText="密码已复制" />}
    </div>
  )
}

export function CreateUserDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [busy, setBusy] = useState(false)

  const close = () => {
    onClose()
    setUsername(''); setEmail(''); setPassword(''); setIsAdmin(false)
  }
  const short = password.length > 0 && password.length < 6
  const canSubmit = !!username.trim() && !!email.trim() && password.length >= 6

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setBusy(true)
    try {
      const u = await api.post<AdminUser>('/api/admin/users', { username: username.trim(), email: email.trim(), password, is_admin: isAdmin })
      await qc.invalidateQueries({ queryKey: USERS_KEY })
      toast.success(`已创建用户「${u.username}」，可以直接登录`)
      close()
    } catch (err) {
      toast.error(errText(err, '创建失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => { if (!o) close() }}
      title="新建用户"
      desc="管理员创建的账号无需审核和邮箱验证，创建后即可登录"
      footer={
        <>
          <Button variant="ghost" onClick={close}>取消</Button>
          <Button variant="primary" type="submit" form="new-user" loading={busy} disabled={!canSubmit}>创建</Button>
        </>
      }
    >
      <form id="new-user" onSubmit={submit} className="space-y-4" autoComplete="off">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="用户名" required htmlFor="nu-name">
            <Input id="nu-name" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={64} autoFocus autoComplete="off" />
          </Field>
          <Field label="邮箱" required htmlFor="nu-email">
            <Input id="nu-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          </Field>
        </div>
        <Field label="初始密码" required htmlFor="nu-pwd" error={short ? '至少 6 位' : undefined} hint="至少 6 位。可以点「随机」生成，创建后请把密码安全地告诉对方">
          <PasswordWithTools id="nu-pwd" value={password} onChange={setPassword} />
        </Field>
        <div className="rounded-[var(--radius-card)] border border-line bg-surface-2/50 px-4 py-1">
          <SwitchRow label="设为管理员" desc="可以管理所有用户、查看全部日志并导出整站备份" checked={isAdmin} onChange={setIsAdmin} />
        </div>
      </form>
    </Dialog>
  )
}

export function ResetPasswordDialog({ target, onClose }: { target: AdminUser | null; onClose: () => void }) {
  const qc = useQueryClient()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  const close = () => { onClose(); setPassword('') }
  const short = password.length > 0 && password.length < 6

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!target || password.length < 6) return
    setBusy(true)
    try {
      await api.patch(`/api/admin/users/${target.id}`, { password })
      await qc.invalidateQueries({ queryKey: USERS_KEY })
      toast.success(`已重置「${target.username}」的密码`)
      close()
    } catch (err) {
      toast.error(errText(err, '重置失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={!!target}
      onOpenChange={(o) => { if (!o) close() }}
      size="sm"
      title={`重置「${target?.username ?? ''}」的密码`}
      desc="重置后该用户所有设备上的登录都会失效，需要用新密码重新登录。"
      footer={
        <>
          <Button variant="ghost" onClick={close}>取消</Button>
          <Button variant="primary" type="submit" form="reset-pwd" loading={busy} disabled={password.length < 6}>重置密码</Button>
        </>
      }
    >
      <form id="reset-pwd" onSubmit={submit} className="space-y-3" autoComplete="off">
        <Field label="新密码" htmlFor="rp-pwd" error={short ? '至少 6 位' : undefined} hint="至少 6 位，记得复制后告诉对方">
          <PasswordWithTools id="rp-pwd" value={password} onChange={setPassword} />
        </Field>
      </form>
    </Dialog>
  )
}
