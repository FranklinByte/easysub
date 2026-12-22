import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Archive, CalendarClock, Download, FileJson, HardDrive, Lock, PlayCircle, ShieldAlert, ShieldCheck, Upload,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { api, download } from '@/api/client'
import { useInvalidateSubscriptionData, useSubscriptions } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/Button'
import { Dialog, useConfirm } from '@/components/ui/Dialog'
import { Field } from '@/components/ui/Field'
import { Badge, EmptyState, Skeleton } from '@/components/ui/misc'
import { SwitchRow } from '@/components/ui/Switch'
import { cn } from '@/lib/cn'
import { dateTime } from '@/lib/format'
import { FileButton, KV, Notice, Panel, PasswordInput, errText, fmtBytes, readJsonFile, saveJsonFile, todayStamp } from './kit'
import { OffsiteBackup } from './OffsiteBackup'

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const arrLen = (v: unknown) => (Array.isArray(v) ? v.length : 0)

export function BackupSection() {
  const { user } = useAuth()
  return (
    <div className="space-y-5">
      <PersonalBackup />
      {user?.is_admin && (
        <>
          <SiteBackup />
          <OffsiteBackup />
          <AutoBackup />
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// 个人数据：导出 / 导入
// ---------------------------------------------------------------------------
interface PersonalFile {
  file: File
  data: Obj
}

function PersonalBackup() {
  const [exporting, setExporting] = useState(false)
  const [pending, setPending] = useState<PersonalFile | null>(null)

  const exportData = async () => {
    setExporting(true)
    try {
      await download('/api/backup/export', `easysub-backup-${todayStamp()}.json`)
      toast.success('备份文件已下载')
    } catch (err) {
      toast.error(errText(err, '导出失败'))
    } finally {
      setExporting(false)
    }
  }

  const pick = async (file: File) => {
    try {
      const data = await readJsonFile(file)
      if (!isObj(data)) throw new Error('备份文件格式不正确')
      if (data.format || (Array.isArray(data.users) && !Array.isArray(data.subscriptions))) {
        throw new Error('这是整站备份文件，请在下方「整站备份与恢复」里导入')
      }
      if (!Array.isArray(data.subscriptions)) throw new Error('备份文件里没有订阅数据（缺少 subscriptions）')
      setPending({ file, data })
    } catch (err) {
      toast.error(errText(err, '读取文件失败'))
    }
  }

  return (
    <Panel icon={<FileJson />} tone="accent" title="我的数据" desc="把你的订阅、自定义分类、付款方式、货币和通知设置导出成一个 JSON 文件，重新部署后导入即可恢复">
      <div className="grid gap-3 sm:grid-cols-2">
        <ActionTile
          icon={<Download />}
          title="导出备份"
          desc="下载 JSON 文件到本机，建议定期导出一份"
          action={<Button variant="primary" icon={<Download className="size-4" />} loading={exporting} onClick={exportData}>导出</Button>}
        />
        <ActionTile
          icon={<Upload />}
          title="导入恢复"
          desc="选择之前导出的文件，导入前会先预览内容"
          action={<FileButton accept="application/json,.json" icon={<Upload className="size-4" />} onFile={pick}>选择文件</FileButton>}
        />
      </div>
      <PersonalImportDialog pending={pending} onClose={() => setPending(null)} />
    </Panel>
  )
}

function ActionTile({ icon, title, desc, action }: { icon: ReactNode; title: string; desc: string; action: ReactNode }) {
  return (
    <div className="flex flex-col justify-between gap-4 rounded-[var(--radius-card)] border border-line bg-surface-2/50 p-4">
      <div className="flex items-start gap-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-3 text-soft [&>svg]:size-[18px]">{icon}</div>
        <div className="min-w-0">
          <div className="text-sm font-medium text-fg">{title}</div>
          <div className="mt-0.5 text-[13px] text-muted">{desc}</div>
        </div>
      </div>
      <div className="flex justify-end">{action}</div>
    </div>
  )
}

function PersonalImportDialog({ pending, onClose }: { pending: PersonalFile | null; onClose: () => void }) {
  const confirm = useConfirm()
  const subs = useSubscriptions()
  const invalidateSubs = useInvalidateSubscriptionData()
  const qc = useQueryClient()
  const [replace, setReplace] = useState(false)
  const [busy, setBusy] = useState(false)

  const d = pending?.data
  const meta = isObj(d?.user) ? d.user : null
  const nSubs = arrLen(d?.subscriptions)
  const current = subs.data?.length ?? 0

  const close = () => { onClose(); setReplace(false) }

  const run = async () => {
    if (!pending) return
    if (replace) {
      const ok = await confirm({
        title: '清空现有订阅后导入？',
        desc: `你现在的 ${current} 个订阅会被全部删除，然后从备份导入 ${nSubs} 个。此操作不能撤销，建议先导出一份当前数据。`,
        confirmText: '清空并导入',
        danger: true,
      })
      if (!ok) return
    }
    setBusy(true)
    try {
      const r = await api.post<{ imported: number }>('/api/backup/import', { data: pending.data, replace })
      invalidateSubs()
      qc.invalidateQueries({ queryKey: ['categories'] })
      qc.invalidateQueries({ queryKey: ['payment-methods'] })
      qc.invalidateQueries({ queryKey: ['currencies'] })
      qc.invalidateQueries({ queryKey: ['bundles'] })
      qc.invalidateQueries({ queryKey: ['me'] })
      toast.success(`已成功导入 ${r.imported} 个订阅`)
      close()
    } catch (err) {
      toast.error(errText(err, '导入失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={!!pending}
      onOpenChange={(o) => { if (!o && !busy) close() }}
      title="导入备份"
      desc="确认文件内容后再导入"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={busy}>取消</Button>
          <Button variant={replace ? 'danger' : 'primary'} loading={busy} onClick={run}>{replace ? '清空并导入' : '开始导入'}</Button>
        </>
      }
    >
      {pending && (
        <div className="space-y-4">
          <FileSummary file={pending.file} />
          <div className="rounded-[var(--radius-card)] border border-line p-4">
            <KV items={[
              { k: '导出时间', v: typeof d?.exported_at === 'string' ? dateTime(d.exported_at) : '—' },
              { k: '来自账号', v: typeof meta?.username === 'string' ? meta.username : '—' },
              { k: '订阅', v: `${nSubs} 个` },
              { k: '分类 / 付款方式', v: `${arrLen(d?.categories)} / ${arrLen(d?.payment_methods)}` },
              { k: '自定义货币', v: `${arrLen(d?.currencies)} 种`, hidden: !arrLen(d?.currencies) },
            ]} />
          </div>
          <div className="rounded-[var(--radius-card)] border border-line bg-surface-2/50 px-4 py-1">
            <SwitchRow
              label="导入前清空我现有的订阅"
              desc={replace ? `会先删除你现在的 ${current} 个订阅` : '关闭时备份里的订阅会追加到现有数据中，可能出现重复'}
              checked={replace}
              onChange={setReplace}
            />
          </div>
          <p className="text-[13px] text-faint">分类、付款方式按名称匹配已有的，没有才新建；备份里的基准货币、预算和通知设置也会一并恢复。</p>
        </div>
      )}
    </Dialog>
  )
}

function FileSummary({ file, extra }: { file: File; extra?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface-2/60 p-3">
      <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-strong"><FileJson className="size-5" /></div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-fg">{file.name}</div>
        <div className="text-[13px] text-muted">{fmtBytes(file.size)}</div>
      </div>
      {extra}
    </div>
  )
}

// ---------------------------------------------------------------------------
// 管理员：整站备份
// ---------------------------------------------------------------------------
interface SiteFile {
  file: File
  data: Obj
  encrypted: boolean
  users: number
}

function SiteBackup() {
  const [password, setPassword] = useState('')
  const [exporting, setExporting] = useState(false)
  const [pending, setPending] = useState<SiteFile | null>(null)
  const short = password.length > 0 && password.length < 12

  const exportAll = async () => {
    if (password.length < 12) { toast.error('整站备份密码至少 12 位'); return }
    setExporting(true)
    try {
      const data = await api.post<Obj>('/api/backup/export-all', { password })
      saveJsonFile(data, `easysub-full-backup-${todayStamp()}.json`)
      const n = typeof data.users_count === 'number' ? data.users_count : null
      toast.success(n != null ? `整站备份已下载（${n} 个用户）` : '整站备份已下载')
    } catch (err) {
      toast.error(errText(err, '导出失败'))
    } finally {
      setExporting(false)
    }
  }

  const pick = async (file: File) => {
    try {
      const data = await readJsonFile(file)
      if (!isObj(data)) throw new Error('备份文件格式不正确')
      const encrypted = typeof data.format === 'string'
      if (!encrypted && !Array.isArray(data.users)) {
        throw new Error(Array.isArray(data.subscriptions) ? '这是个人备份文件，请在上方「我的数据」里导入' : '备份文件格式不正确：缺少 users')
      }
      const users = encrypted ? (typeof data.users_count === 'number' ? data.users_count : 0) : arrLen(data.users)
      setPending({ file, data, encrypted, users })
    } catch (err) {
      toast.error(errText(err, '读取文件失败'))
    }
  }

  return (
    <Panel
      icon={<Archive />}
      title="整站备份与恢复"
      desc="把所有成员的账户和数据打包成一个加密文件，换服务器或重新部署后可以整站恢复"
      action={<Badge tone="accent">管理员</Badge>}
    >
      <Notice tone="info" icon={<Lock />} className="mb-4">
        整站备份包含每个账户的密码哈希和两步验证密钥，所以必须设置密码加密。导出和恢复用同一个密码，请另外妥善保存，忘记就无法恢复。
      </Notice>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
        <Field
          label="整站备份密码"
          htmlFor="full-pwd"
          className="lg:w-80"
          error={short ? `至少 12 位，还差 ${12 - password.length} 位` : undefined}
          hint="至少 12 位"
        >
          <PasswordInput id="full-pwd" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" invalid={short} />
        </Field>
        <div className="flex flex-wrap gap-2 lg:pt-[26px]">
          <Button variant="primary" icon={<Download className="size-4" />} loading={exporting} disabled={password.length < 12} onClick={exportAll}>导出整站备份</Button>
          <FileButton accept="application/json,.json" icon={<Upload className="size-4" />} onFile={pick}>导入整站恢复</FileButton>
        </div>
      </div>
      <SiteImportDialog pending={pending} defaultPassword={password} onClose={() => setPending(null)} />
    </Panel>
  )
}

function SiteImportDialog({ pending, defaultPassword, onClose }: { pending: SiteFile | null; defaultPassword: string; onClose: () => void }) {
  const confirm = useConfirm()
  const qc = useQueryClient()
  const [password, setPassword] = useState<string | null>(null)
  const [replace, setReplace] = useState(false)
  const [busy, setBusy] = useState(false)
  const pwd = password ?? defaultPassword

  const close = () => { onClose(); setPassword(null); setReplace(false) }

  const run = async () => {
    if (!pending) return
    if (pending.encrypted && !pwd) { toast.error('请填写整站备份密码'); return }
    const ok = await confirm({
      title: replace ? '清空并整站恢复？' : '从整站备份恢复？',
      desc: (
        <span className="block space-y-1.5">
          <span className="block">备份里的 {pending.users || '全部'} 个账户会按用户名匹配恢复，不存在的账户会用备份里的密码和两步验证重新创建。</span>
          {replace && <span className="block text-late">每个账户现有的订阅都会先被清空，此操作不能撤销。</span>}
          <span className="block">恢复后所有已有账户（包括你自己）都需要重新登录。</span>
        </span>
      ),
      confirmText: replace ? '清空并恢复' : '开始恢复',
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    try {
      const r = await api.post<{ users: number; created_users: number; imported: number }>('/api/backup/import-all', {
        data: pending.data,
        password: pending.encrypted ? pwd : null,
        replace,
      })
      qc.invalidateQueries()
      toast.success(`已恢复 ${r.users} 个用户（新建 ${r.created_users} 个），共导入 ${r.imported} 个订阅`)
      close()
    } catch (err) {
      toast.error(errText(err, '恢复失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={!!pending}
      onOpenChange={(o) => { if (!o && !busy) close() }}
      title="导入整站备份"
      desc="恢复全部成员的账户与数据"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={busy}>取消</Button>
          <Button variant="danger" loading={busy} onClick={run} disabled={pending?.encrypted && !pwd}>{replace ? '清空并恢复' : '开始恢复'}</Button>
        </>
      }
    >
      {pending && (
        <div className="space-y-4">
          <FileSummary
            file={pending.file}
            extra={<Badge tone={pending.encrypted ? 'ok' : 'soon'}>{pending.encrypted ? <><Lock className="size-3" />已加密</> : '未加密'}</Badge>}
          />
          <div className="rounded-[var(--radius-card)] border border-line p-4">
            <KV items={[
              { k: '账户数量', v: pending.users ? `${pending.users} 个` : '—' },
              { k: '导出时间', v: typeof pending.data.exported_at === 'string' ? dateTime(pending.data.exported_at) : '加密文件，恢复时读取', hidden: pending.encrypted && typeof pending.data.exported_at !== 'string' },
            ]} />
          </div>
          {pending.encrypted && (
            <Field label="整站备份密码" required htmlFor="full-import-pwd" hint="导出这份备份时设置的密码；自动备份文件用服务器的 BACKUP_PASSWORD">
              <PasswordInput id="full-import-pwd" value={pwd} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
            </Field>
          )}
          <div className="rounded-[var(--radius-card)] border border-line bg-surface-2/50 px-4 py-1">
            <SwitchRow
              label="每个用户导入前清空其现有订阅"
              desc="关闭时备份里的订阅会追加到现有数据中，可能出现重复"
              checked={replace}
              onChange={setReplace}
            />
          </div>
        </div>
      )}
    </Dialog>
  )
}

// ---------------------------------------------------------------------------
// 管理员：服务器本地自动备份
// ---------------------------------------------------------------------------
interface AutoBackupInfo {
  dir: string
  keep: number
  enabled: boolean
  files: { name: string; size: number; modified: string }[]
}

function AutoBackup() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['backup', 'auto'], queryFn: () => api.get<AutoBackupInfo>('/api/backup/auto') })
  const [running, setRunning] = useState(false)

  const run = async () => {
    setRunning(true)
    try {
      const r = await api.post<{ ok?: boolean; file?: string; users?: number; skipped?: string }>('/api/backup/auto/run')
      if (r.skipped) toast.warning(r.skipped)
      else toast.success(`已备份到 ${r.file}（${r.users ?? 0} 个用户）`)
      qc.invalidateQueries({ queryKey: ['backup', 'auto'] })
    } catch (err) {
      toast.error(errText(err, '备份失败'))
    } finally {
      setRunning(false)
    }
  }

  const info = q.data
  return (
    <Panel
      icon={<CalendarClock />}
      tone={info?.enabled ? 'ok' : info ? 'soon' : 'default'}
      title="每日自动备份"
      desc="服务器每天凌晨 3:30 自动把整站数据加密导出到本地目录，多一层保险"
      action={info && <Badge tone={info.enabled ? 'ok' : 'soon'} dot>{info.enabled ? '已启用' : '已暂停'}</Badge>}
    >
      {q.isLoading ? (
        <Skeleton className="h-24" />
      ) : q.isError ? (
        <p className="text-[14px] text-late">{errText(q.error, '加载失败')}</p>
      ) : info && (
        <div className="space-y-4">
          {info.enabled ? (
            <Notice tone="ok" icon={<ShieldCheck />}>
              备份文件保存在服务器的 <code className="font-mono text-[13px] text-fg">{info.dir}</code> 目录，保留最近 {info.keep} 份，用服务器环境变量 <code className="font-mono text-[13px] text-fg">BACKUP_PASSWORD</code> 加密。
              需要恢复时，把文件下载到本机，在上方「导入整站恢复」中选择它并填入同一个密码。
            </Notice>
          ) : (
            <Notice tone="soon" icon={<ShieldAlert />} title="服务器没有配置 BACKUP_PASSWORD">
              自动备份不会降级成明文，所以现在已暂停。在 <code className="font-mono text-[13px] text-fg">.env</code> 或 docker-compose 的环境变量里设置至少 12 位的
              <code className="mx-1 font-mono text-[13px] text-fg">BACKUP_PASSWORD</code>并重启服务即可启用。
            </Notice>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[14px] text-muted">
              <HardDrive className="size-4 text-faint" />已有 {info.files.length} 份 · 最多保留 {info.keep} 份
            </div>
            <Button icon={<PlayCircle className="size-4" />} loading={running} onClick={run} disabled={!info.enabled}>立即备份一次</Button>
          </div>

          {info.files.length === 0 ? (
            <EmptyState className="rounded-[var(--radius-card)] border border-dashed border-line py-8" icon={<Archive />} title="还没有自动备份文件" desc={info.enabled ? '等到明天凌晨，或点「立即备份一次」' : '配置 BACKUP_PASSWORD 后才会开始备份'} />
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line">
              {info.files.map((f, i) => (
                <li key={f.name} className="flex items-center gap-3 px-3.5 py-2.5">
                  <FileJson className={cn('size-4 shrink-0', i === 0 ? 'text-accent' : 'text-faint')} />
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-fg">{f.name}</span>
                  {i === 0 && <Badge tone="accent" className="hidden sm:inline-flex">最新</Badge>}
                  <span className="num shrink-0 text-[13px] text-muted">{fmtBytes(f.size)}</span>
                  <span className="num hidden shrink-0 text-[13px] text-faint sm:inline">{dateTime(f.modified)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[13px] leading-relaxed text-faint">使用 SQLite 时，同目录还会保留最近 7 份数据库快照（sqlite-日期.db）。备份文件只存在服务器上，网页里不能直接下载。</p>
        </div>
      )}
    </Panel>
  )
}
