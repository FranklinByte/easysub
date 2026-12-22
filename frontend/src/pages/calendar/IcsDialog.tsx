import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Check, Copy, ExternalLink, KeyRound, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { Button } from '@/components/ui/Button'
import { Dialog, useConfirm } from '@/components/ui/Dialog'
import { Input } from '@/components/ui/Field'
import { Skeleton, Tabs } from '@/components/ui/misc'

interface CalendarToken { token: string; path: string }

const TOKEN_KEY = ['calendar', 'token'] as const

type Platform = 'apple' | 'google' | 'outlook'

const STEPS: Record<Platform, string[]> = {
  apple: [
    '复制上面的链接。',
    'iPhone / iPad：打开「设置」→「日历」→「账户」→「添加账户」→「其他」→「添加已订阅的日历」（iOS 18 起在「设置」→「App」→「日历」里）。',
    '粘贴链接，点「下一步」再「存储」。Mac 上可在「日历」App 菜单「文件」→「新建日历订阅」。',
  ],
  google: [
    '在电脑浏览器打开 Google 日历网页版（手机 App 不能添加订阅）。',
    '左侧「其他日历」旁点「+」→「通过网址添加」。',
    '粘贴链接，点「添加日历」。之后手机上的 Google 日历会自动同步，通常几个小时刷新一次。',
  ],
  outlook: [
    '打开 Outlook 网页版或新版 Outlook，进入「日历」。',
    '点「添加日历」→「从 Web 订阅」（旧版叫「从 Internet 订阅」）。',
    '粘贴链接，起个名字后点「导入」。',
  ],
}

/** 当前是否通过本机 / 内网地址访问：云端日历拉取不到这种地址 */
function isPrivateHost(host: string) {
  return host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' || host.endsWith('.local') || host.endsWith('.lan')
    || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
}

export function IcsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient()
  const confirm = useConfirm()
  const [platform, setPlatform] = useState<Platform>('apple')
  const [copied, setCopied] = useState(false)
  const q = useQuery({
    queryKey: TOKEN_KEY,
    queryFn: () => api.get<CalendarToken>('/api/calendar/token'),
    enabled: open,
    staleTime: Infinity,
  })
  const reset = useMutation({
    mutationFn: () => api.get<CalendarToken>('/api/calendar/token', { reset: true }),
    onSuccess: (data) => {
      qc.setQueryData(TOKEN_KEY, data)
      setCopied(false)
      toast.success('链接已重置，旧链接已失效')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const url = q.data ? `${location.origin}${q.data.path}` : ''
  const webcal = url.replace(/^https?:/, 'webcal:')
  const privateHost = isPrivateHost(location.hostname)

  async function copy() {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      toast.success('已复制到剪贴板')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('浏览器不允许自动复制，请手动选中链接复制')
    }
  }

  async function doReset() {
    const ok = await confirm({
      title: '重置订阅链接？',
      desc: '旧链接会立刻失效，已经订阅过的日历需要删掉后用新链接重新订阅。',
      confirmText: '重置链接',
      danger: true,
    })
    if (ok) reset.mutate()
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="订阅到手机日历"
      desc="把续费日同步到 Apple、Google、Outlook 日历，由系统日历提前 1 天提醒。"
      size="md"
      footer={<Button variant="ghost" onClick={() => onOpenChange(false)}>完成</Button>}
    >
      <div className="space-y-5">
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-[14px] font-medium text-soft">
            <KeyRound className="size-3.5 text-muted" />你的私有订阅链接
          </div>
          {q.isLoading ? (
            <Skeleton className="h-9" />
          ) : q.isError ? (
            <div className="rounded-[var(--radius-ctl)] border border-late/30 bg-late-soft px-3 py-2 text-[14px] text-late">
              获取链接失败：{(q.error as Error).message}
              <button className="ml-2 underline underline-offset-2" onClick={() => q.refetch()}>重试</button>
            </div>
          ) : (
            <div className="flex gap-2">
              <Input
                readOnly
                value={url}
                aria-label="日历订阅链接"
                onFocus={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 font-mono text-[13px] text-soft"
              />
              <Button variant="primary" onClick={copy} icon={copied ? <Check className="size-4" /> : <Copy className="size-4" />} aria-label="复制链接">
                <span className="hidden sm:inline">{copied ? '已复制' : '复制'}</span>
              </Button>
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] text-faint">拿到链接的人都能看到你的续费安排，请勿外泄。</p>
            <Button variant="ghost" size="sm" icon={<RotateCcw className="size-3.5" />} loading={reset.isPending} disabled={!q.data} onClick={doReset}>
              重置链接
            </Button>
          </div>
        </div>

        {privateHost && (
          <div className="flex gap-2.5 rounded-[var(--radius-card)] border border-soon/25 bg-soon-soft px-3 py-2.5 text-[13px] text-soon">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <p>你现在是通过本机或内网地址打开的页面，Google、Outlook 这类云端日历访问不到这个链接，手机也只能在同一网络下同步。建议用公网域名打开本页面后再复制。</p>
          </div>
        )}

        <div>
          <Tabs
            value={platform}
            onChange={(v) => setPlatform(v as Platform)}
            items={[
              { value: 'apple', label: 'Apple 日历' },
              { value: 'google', label: 'Google 日历' },
              { value: 'outlook', label: 'Outlook' },
            ]}
            className="w-full [&>button]:flex-1 [&>button]:justify-center"
          />
          <ol className="mt-3 space-y-2.5">
            {STEPS[platform].map((s, i) => (
              <li key={i} className="flex gap-3 text-[14px] leading-relaxed text-soft">
                <span className="num mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-surface-3 text-[12px] font-semibold text-muted">{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
          {platform === 'apple' && url && (
            <a href={webcal} className="mt-3 inline-flex items-center gap-1.5 text-[14px] text-accent-strong hover:underline">
              <ExternalLink className="size-3.5" />在本机直接用日历 App 打开（webcal 链接）
            </a>
          )}
        </div>

        <div className="rounded-[var(--radius-card)] border border-line bg-surface-2/60 px-3.5 py-3 text-[13px] leading-relaxed text-muted">
          日历里会出现每个启用中、勾选了「显示在日历」的订阅的<span className="text-soft">下一次续费日</span>。
          标记续费后，日历 App 下次刷新时会自动换成新的日期（各家刷新频率不同，从几分钟到一天不等）。
        </div>
      </div>
    </Dialog>
  )
}
