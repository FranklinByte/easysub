// CSV 导入：读本地文件 → 预览 → POST /api/subscriptions/import-csv { content }
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, FileSpreadsheet, FileUp, Download } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { qk, useInvalidateSubscriptionData } from '@/api/hooks'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { cn } from '@/lib/cn'
import { parseCsv } from './csv'

const COLUMNS: { key: string; desc: string }[] = [
  { key: 'name', desc: '名称（必填）' },
  { key: 'plan', desc: '套餐' },
  { key: 'category', desc: '分类名，需与现有分类完全一致，否则会新建' },
  { key: 'amount', desc: '金额' },
  { key: 'currency', desc: '货币代码，如 CNY、USD；留空用基准货币' },
  { key: 'billing_type', desc: 'recurring 周期 / one_time 买断 / collect 只收款' },
  { key: 'cycle', desc: 'day / week / month / year' },
  { key: 'cycle_count', desc: '每几个周期，默认 1' },
  { key: 'start_date', desc: '开始日期 YYYY-MM-DD' },
  { key: 'next_renewal_date', desc: '下次续费日，留空自动推算' },
  { key: 'remark', desc: '个性化备注' },
  { key: 'url', desc: '官网' },
  { key: 'remind_days_before', desc: '提前提醒天数，如 7,3,1' },
  { key: 'billing_anchor_day', desc: '月付锚定日 1–31（选填）' },
]

const TEMPLATE =
  '\uFEFF' + COLUMNS.map((c) => c.key).join(',') + '\n' +
  'Netflix,高级版,"流媒体 / Streaming",72,HKD,recurring,month,1,2026-01-26,,家庭共享,https://netflix.com,"7,3,1",\n' +
  '搬瓦工 CN2 GIA,1C1G,"VPS / 服务器",49.99,USD,recurring,year,1,2025-12-23,,香港主力机,,"7,3,1",\n'

interface Preview { fileName: string; content: string; header: string[]; rows: string[][]; valid: number; unknown: string[] }

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'easysub-import-template.csv'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function CsvImportDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)
  const invalidate = useInvalidateSubscriptionData()
  const qc = useQueryClient()

  const read = async (file: File | undefined) => {
    if (!file) return
    setError('')
    setPreview(null)
    if (file.size > 5 * 1024 * 1024) return setError('文件太大（上限 5MB）')
    const content = await file.text()
    const all = parseCsv(content)
    if (!all.length) return setError('文件是空的')
    const header = all[0].map((h) => h.trim())
    if (!header.includes('name')) return setError('第一行必须是表头，并且包含 name 列。可以先下载模板参考格式。')
    const nameIdx = header.indexOf('name')
    const rows = all.slice(1)
    const known = new Set(COLUMNS.map((c) => c.key))
    setPreview({
      fileName: file.name,
      content,
      header,
      rows,
      valid: rows.filter((r) => (r[nameIdx] || '').trim()).length,
      unknown: header.filter((h) => h && !known.has(h)),
    })
    if (ref.current) ref.current.value = ''
  }

  const m = useMutation({
    mutationFn: () => api.post<{ ok: boolean; imported: number }>('/api/subscriptions/import-csv', { content: preview!.content }),
    onSuccess: (r) => {
      toast.success(`已导入 ${r.imported} 个订阅`)
      invalidate()
      qc.invalidateQueries({ queryKey: qk.categories })
      onClose()
    },
    onError: (e: Error) => setError(e.message),
  })

  const col = (name: string) => preview?.header.indexOf(name) ?? -1
  const shown = ['name', 'plan', 'category', 'amount', 'currency', 'cycle', 'next_renewal_date'].filter((c) => col(c) >= 0)

  return (
    <Dialog
      open
      onOpenChange={(o) => { if (!o && !m.isPending) onClose() }}
      title="从 CSV 导入"
      desc="批量添加订阅。导入只会新增，不会修改或删除已有订阅。"
      size="lg"
      footer={
        <>
          <Button variant="ghost" className="mr-auto" icon={<Download className="size-4" />} onClick={downloadTemplate}>下载模板</Button>
          <Button variant="ghost" onClick={onClose} disabled={m.isPending}>取消</Button>
          <Button variant="primary" loading={m.isPending} disabled={!preview || !preview.valid} onClick={() => m.mutate()}>
            {preview?.valid ? `导入 ${preview.valid} 项` : '导入'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true) }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); read(e.dataTransfer.files[0]) }}
          className={cn('flex flex-col items-center gap-2 rounded-[var(--radius-card)] border border-dashed px-4 py-6 text-center transition-colors', over ? 'border-accent bg-accent-soft' : 'border-line-strong')}
        >
          <span className="grid size-10 place-items-center rounded-[var(--radius-card)] bg-surface-3 text-soft"><FileSpreadsheet className="size-5" /></span>
          {preview ? (
            <div className="text-[14px] text-fg">{preview.fileName} · 共 {preview.rows.length} 行，可导入 <span className="font-semibold text-accent-strong">{preview.valid}</span> 项</div>
          ) : <div className="text-[14px] text-soft">把 .csv 文件拖到这里，或</div>}
          <Button size="sm" icon={<FileUp className="size-3.5" />} onClick={() => ref.current?.click()}>{preview ? '换一个文件' : '选择文件'}</Button>
          <input ref={ref} type="file" accept=".csv,text/csv" hidden onChange={(e) => read(e.target.files?.[0])} />
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-[var(--radius-card)] border border-late/30 bg-late-soft px-3 py-2.5 text-[14px] text-late">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />{error}
          </div>
        )}

        {preview && preview.unknown.length > 0 && (
          <p className="text-[13px] text-soon">这些列不认识，会被忽略：{preview.unknown.join('、')}</p>
        )}

        {preview && preview.rows.length > 0 && (
          <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
            <table className="w-full min-w-[520px] text-left text-[13px]">
              <thead className="bg-surface-2 text-faint">
                <tr>{shown.map((c) => <th key={c} className="px-3 py-2 font-medium">{c}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-line">
                {preview.rows.slice(0, 8).map((r, i) => (
                  <tr key={i} className={cn(!(r[col('name')] || '').trim() && 'opacity-40')}>
                    {shown.map((c) => <td key={c} className="max-w-48 truncate px-3 py-1.5 text-soft">{r[col(c)] || <span className="text-faint">—</span>}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            {preview.rows.length > 8 && <div className="border-t border-line px-3 py-1.5 text-[13px] text-muted">只预览前 8 行</div>}
          </div>
        )}

        <details className="group rounded-[var(--radius-card)] border border-line bg-surface-2/50 px-3 py-2">
          <summary className="cursor-pointer text-[14px] text-soft select-none">支持的列（第一行为表头，只有 name 必填）</summary>
          <dl className="mt-2 grid gap-x-4 gap-y-1 text-[13px] sm:grid-cols-2">
            {COLUMNS.map((c) => (
              <div key={c.key} className="flex gap-2">
                <dt className="shrink-0 font-mono text-accent-strong">{c.key}</dt>
                <dd className="text-muted">{c.desc}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-[13px] text-faint">「导出 CSV」得到的文件可以直接导入（例如迁移到另一个账号）。</p>
        </details>
      </div>
    </Dialog>
  )
}
