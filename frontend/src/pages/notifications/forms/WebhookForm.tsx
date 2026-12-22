import { useId, useRef } from 'react'
import { Field, Textarea } from '@/components/ui/Field'
import { CodeBlock, FormGrid, HeaderListEditor, HelpBox, NumberInput, SecretInput, UrlListEditor } from '../fields'
import type { ChannelFormProps } from './shared'

const PLACEHOLDERS = [
  { key: 'text', desc: '提醒正文' },
  { key: 'subject', desc: '标题' },
  { key: 'event', desc: '事件类型，如 reminder / digest' },
  { key: 'timestamp', desc: 'Unix 时间戳（秒）' },
]

const tag = (k: string) => `{{${k}}}`

export function WebhookForm({ value, saved, onChange }: ChannelFormProps<'webhook'>) {
  const id = useId()
  const tplRef = useRef<HTMLTextAreaElement>(null)

  /** 在光标处插入占位符 */
  const insert = (k: string) => {
    const el = tplRef.current
    const t = tag(k)
    if (!el) { onChange({ template: value.template + t }); return }
    const start = el.selectionStart ?? value.template.length
    const end = el.selectionEnd ?? start
    const next = value.template.slice(0, start) + t + value.template.slice(end)
    onChange({ template: next })
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(start + t.length, start + t.length) })
  }

  return (
    <div className="flex flex-col gap-5">
      <UrlListEditor
        label="目标地址"
        urls={value.urls}
        onChange={(urls) => onChange({ urls })}
        placeholder="https://example.com/hook"
        emptyText="还没有目标地址，点这里添加"
        hint="每次提醒会向这里的每个地址 POST 一份 JSON。"
      />

      <Field label="签名密钥（可选）" htmlFor={`${id}-secret`} hint="填了之后，请求头 X-EasySub-Signature 会带上请求体的 HMAC-SHA256 签名，接收方可以用来校验来源。">
        <SecretInput id={`${id}-secret`} value={value.secret} saved={saved.secret} placeholder="HMAC-SHA256 签名密钥" onChange={(v) => onChange({ secret: v })} />
      </Field>

      <HeaderListEditor headers={value.headers} onChange={(headers) => onChange({ headers })} />

      <Field label="文本模板（可选）" htmlFor={`${id}-tpl`}>
        <Textarea
          ref={tplRef}
          id={`${id}-tpl`}
          rows={3}
          value={value.template}
          spellCheck={false}
          placeholder={`${tag('subject')}\n${tag('text')}`}
          className="font-mono text-[14px]"
          onChange={(e) => onChange({ template: e.target.value })}
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[13px] text-faint">点击插入：</span>
          {PLACEHOLDERS.map((p) => (
            <button
              key={p.key}
              type="button"
              title={p.desc}
              onClick={() => insert(p.key)}
              className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[13px] text-soft transition-colors hover:border-accent/50 hover:text-accent-strong"
            >
              {tag(p.key)}
            </button>
          ))}
        </div>
        <p className="text-[13px] text-faint">模板渲染后放进请求体的 text 字段；留空则直接发送提醒原文。</p>
      </Field>

      <FormGrid>
        <Field label="请求超时（毫秒）" htmlFor={`${id}-timeout`} hint="留空为 5000">
          <NumberInput id={`${id}-timeout`} value={value.timeout_ms} min={1000} placeholder="5000" onChange={(v) => onChange({ timeout_ms: v })} />
        </Field>
        <Field label="失败重试次数" htmlFor={`${id}-retries`} hint="每个地址额外重试的次数，留空为 0">
          <NumberInput id={`${id}-retries`} value={value.max_retries} min={0} max={10} placeholder="3" onChange={(v) => onChange({ max_retries: v })} />
        </Field>
      </FormGrid>

      <HelpBox title="请求格式">
        <p>以 <code className="font-mono text-fg">POST</code> 发送，<code className="font-mono text-fg">Content-Type: application/json</code>，请求体如下：</p>
        <CodeBlock>{`{
  "text": "模板渲染结果或提醒原文",
  "subject": "续费提醒：Netflix",
  "event": "reminder",
  "timestamp": 1766200000
}`}</CodeBlock>
        <p className="text-muted">配置了签名密钥时，签名为对原始请求体字节做 HMAC-SHA256 后的十六进制字符串。</p>
      </HelpBox>
    </div>
  )
}
