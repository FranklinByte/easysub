// 异地备份：每天把加密后的整站备份发到自己的 Telegram。服务器没了，换台机器导入就能恢复
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Send } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { api } from '@/api/client'
import type { OffsiteBackup as State } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { Skeleton } from '@/components/ui/misc'
import { SwitchRow } from '@/components/ui/Switch'
import { Panel } from './kit'

export function OffsiteBackup() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['offsite'], queryFn: () => api.get<State>('/api/backup/offsite') })
  const [password, setPassword] = useState('')
  const done = (s: State, msg: string) => { qc.setQueryData(['offsite'], s); setPassword(''); toast.success(msg) }
  const save = useMutation({
    mutationFn: (enabled: boolean) => api.put<State>('/api/backup/offsite', { enabled, password: password || undefined }),
    onSuccess: (s) => done(s, s.enabled ? '已开启，每天凌晨发一份' : '已关闭'),
    onError: (e: Error) => toast.error(e.message),
  })
  const run = useMutation({
    mutationFn: () => api.post<State>('/api/backup/offsite/run'),
    onSuccess: (s) => done(s, '已发到你的 Telegram'),
    onError: (e: Error) => { toast.error(e.message); void q.refetch() },
  })
  const s = q.data
  return (
    <Panel icon={<Send />} tone="accent" title="异地备份" desc="每天把整站备份加密后发到你的 Telegram。服务器的硬盘坏了，也能在新机器上导入恢复">
      {!s ? <Skeleton className="h-24" /> : !s.telegram_ready ? (
        <p className="text-[15px] text-muted">要先接通 Telegram。<Link to="/notifications" className="text-accent-strong underline underline-offset-2">去配置</Link></p>
      ) : (
        <div className="space-y-4">
          <Field label={s.has_password ? '换一个备份密码' : '备份密码'} htmlFor="offsite-pw"
            hint={s.has_password ? '已经设过。换了以后，旧备份仍要用旧密码打开' : '至少 12 位，恢复时要用。服务器没了就只能靠你自己记得，请存到密码管理器'}>
            <Input id="offsite-pw" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="max-w-sm" />
          </Field>
          <SwitchRow
            label="每天自动发送"
            desc={s.last_error ? <span className="text-late">上次没发出去：{s.last_error}</span> : s.last_ok ? `上次发送 ${s.last_ok.replace('T', ' ')}` : '还没有发送过'}
            checked={s.enabled}
            disabled={save.isPending || (!s.has_password && password.length < 12)}
            onChange={(v) => save.mutate(v)}
          />
          <div className="flex flex-wrap gap-2">
            {password.length >= 12 && s.has_password && <Button variant="primary" loading={save.isPending} onClick={() => save.mutate(s.enabled)}>保存新密码</Button>}
            <Button loading={run.isPending} disabled={!s.has_password} onClick={() => run.mutate()}>现在发一份</Button>
          </div>
        </div>
      )}
    </Panel>
  )
}
