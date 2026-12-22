import { useId } from 'react'
import { Field, Input } from '@/components/ui/Field'
import { Switch } from '@/components/ui/Switch'
import { FormGrid, NumberInput, SecretInput } from '../fields'
import type { ChannelFormProps } from './shared'

export function EmailForm({ value, saved, onChange }: ChannelFormProps<'email'>) {
  const id = useId()
  // 切换 SSL 时，如果端口还是对方的常用默认值，顺手改成对应的端口
  const toggleSsl = (ssl: boolean) => {
    const patch: Partial<typeof value> = { ssl }
    if (ssl && (value.port === 587 || value.port === null)) patch.port = 465
    if (!ssl && (value.port === 465 || value.port === null)) patch.port = 587
    onChange(patch)
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 @md:grid-cols-[minmax(0,1fr)_8rem]">
        <Field label="SMTP 服务器" htmlFor={`${id}-host`}>
          <Input id={`${id}-host`} value={value.host} placeholder="smtp.example.com" spellCheck={false} className="font-mono text-[14px]" onChange={(e) => onChange({ host: e.target.value })} />
        </Field>
        <Field label="端口" htmlFor={`${id}-port`}>
          <NumberInput id={`${id}-port`} value={value.port} min={1} max={65535} placeholder={value.ssl ? '465' : '587'} onChange={(v) => onChange({ port: v })} />
        </Field>
      </div>
      <label htmlFor={`${id}-ssl`} className="flex cursor-pointer items-center justify-between gap-4 rounded-[var(--radius-card)] border border-line bg-surface-2/50 px-3.5 py-2.5">
        <span className="min-w-0">
          <span className="block text-[14px] font-medium text-fg">SSL/TLS 加密连接</span>
          <span className="mt-0.5 block text-[13px] text-muted">
            {value.ssl ? '直接用 SSL 连接，通常是 465 端口' : '关闭后先明文连接再 STARTTLS 升级，通常是 587 端口'}
          </span>
        </span>
        <Switch id={`${id}-ssl`} checked={value.ssl} onChange={toggleSsl} />
      </label>
      <FormGrid>
        <Field label="用户名" htmlFor={`${id}-user`}>
          <Input id={`${id}-user`} value={value.username} placeholder="邮箱账号" autoComplete="off" spellCheck={false} onChange={(e) => onChange({ username: e.target.value })} />
        </Field>
        <Field label="密码" htmlFor={`${id}-pwd`} hint="QQ、163 等邮箱这里填授权码，不是登录密码">
          <SecretInput id={`${id}-pwd`} value={value.password} saved={saved.password} placeholder="密码或授权码" onChange={(v) => onChange({ password: v })} />
        </Field>
      </FormGrid>
      <FormGrid>
        <Field label="发件人地址" htmlFor={`${id}-from`} hint="留空时使用用户名">
          <Input id={`${id}-from`} value={value.from} placeholder="noreply@example.com" spellCheck={false} onChange={(e) => onChange({ from: e.target.value })} />
        </Field>
        <Field label="收件人地址" htmlFor={`${id}-to`} hint="多个收件人用逗号分隔">
          <Input id={`${id}-to`} value={value.to} placeholder="me@example.com" spellCheck={false} onChange={(e) => onChange({ to: e.target.value })} />
        </Field>
      </FormGrid>
    </div>
  )
}
