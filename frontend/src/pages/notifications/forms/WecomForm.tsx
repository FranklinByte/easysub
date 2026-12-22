import { ExternalLink, ShieldCheck } from 'lucide-react'
import { useId, useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { Button } from '@/components/ui/Button'
import { Field, Input, NativeSelect } from '@/components/ui/Field'
import { CodeBlock, FormGrid, HelpBox, Notice, SecretInput, Segmented, Steps } from '../fields'
import type { WecomConf } from '../types'
import type { ChannelFormProps } from './shared'

interface AgentInfo { agentid?: number | string; name?: string; users?: number; parties?: number; tags?: number }

const mono = 'font-mono text-[14px]'

const NGINX = `location ^~ /cgi-bin/gettoken       { proxy_pass https://qyapi.weixin.qq.com; }
location ^~ /cgi-bin/message/send   { proxy_pass https://qyapi.weixin.qq.com; }
location ^~ /cgi-bin/agent/get      { proxy_pass https://qyapi.weixin.qq.com; }`

const SOCAT = `services:
  wxproxy:
    image: alpine/socat
    command: TCP-LISTEN:9090,fork,reuseaddr TCP:qyapi.weixin.qq.com:443
    ports: ["8543:9090"]
    restart: always`

export function WecomForm({ value, saved, onChange }: ChannelFormProps<'wecom'>) {
  const id = useId()
  const mode = value.mode || 'webhook'
  const [checking, setChecking] = useState(false)
  const [agent, setAgent] = useState<AgentInfo | null>(null)

  const check = async () => {
    setChecking(true)
    setAgent(null)
    try {
      const r = await api.post<{ ok: boolean; agent: AgentInfo }>('/api/notifications/wecom/check', { config: value })
      setAgent(r.agent || {})
      toast.success('应用连接成功')
    } catch (e) {
      toast.error((e as Error).message || '检查失败')
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Field label="推送方式">
        <Segmented<WecomConf['mode']>
          ariaLabel="推送方式"
          value={mode}
          onChange={(m) => { onChange({ mode: m }); setAgent(null) }}
          options={[
            { value: 'webhook', label: '群机器人', desc: '最简单：只要一个群机器人 Webhook，提醒发到该群，不需要管理员权限。' },
            { value: 'app', label: '自建应用（推荐）', desc: '企业ID + 应用ID + Secret，可推送给指定成员 / 部门 / 标签，配合「微信插件」能直接在微信里收。' },
          ]}
        />
      </Field>

      {mode === 'webhook' ? (
        <Field label="群机器人 Webhook" htmlFor={`${id}-url`} hint="企业微信群 → 右上角「···」→ 群机器人 → 添加机器人 → 复制 Webhook 地址。">
          <Input id={`${id}-url`} value={value.url} placeholder="https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=…" spellCheck={false} className={mono} onChange={(e) => onChange({ url: e.target.value })} />
        </Field>
      ) : (
        <>
          <Field label="企业ID（CorpID）" htmlFor={`${id}-corp`} hint="管理后台 → 我的企业 → 企业信息，页面最下方。">
            <Input id={`${id}-corp`} value={value.corp_id} placeholder="ww1234567890abcdef" spellCheck={false} className={mono} onChange={(e) => onChange({ corp_id: e.target.value })} />
          </Field>
          <FormGrid>
            <Field label="应用ID（AgentId）" htmlFor={`${id}-agent`}>
              <Input id={`${id}-agent`} value={String(value.agent_id ?? '')} placeholder="1000002" inputMode="numeric" spellCheck={false} className={mono} onChange={(e) => onChange({ agent_id: e.target.value })} />
            </Field>
            <Field label="应用 Secret" htmlFor={`${id}-secret`}>
              <SecretInput id={`${id}-secret`} value={value.secret} saved={saved.secret} placeholder="应用 Secret" onChange={(v) => onChange({ secret: v })} />
            </Field>
          </FormGrid>
          <p className="-mt-2 text-[13px] text-faint">应用管理 → 应用 → 自建 → 打开你的应用，页面里能看到 AgentId 和 Secret。</p>

          <Field label="API 代理（可选）" htmlFor={`${id}-proxy`} hint="留空走官方 qyapi.weixin.qq.com。服务器出口 IP 不固定、加不了可信 IP 时，填自建反代地址（需要反代 /cgi-bin/gettoken、/cgi-bin/message/send 和 /cgi-bin/agent/get）。">
            <Input id={`${id}-proxy`} value={value.proxy_base} placeholder="https://qyapi.weixin.qq.com" spellCheck={false} className={mono} onChange={(e) => onChange({ proxy_base: e.target.value })} />
          </Field>

          <FormGrid cols={3}>
            <Field label="接收成员" htmlFor={`${id}-touser`}>
              <Input id={`${id}-touser`} value={value.to_user} placeholder="@all 或 UserID，用 | 分隔" spellCheck={false} className={mono} onChange={(e) => onChange({ to_user: e.target.value })} />
            </Field>
            <Field label="接收部门" htmlFor={`${id}-toparty`}>
              <Input id={`${id}-toparty`} value={value.to_party} placeholder="部门 ID，可选" spellCheck={false} className={mono} onChange={(e) => onChange({ to_party: e.target.value })} />
            </Field>
            <Field label="接收标签" htmlFor={`${id}-totag`}>
              <Input id={`${id}-totag`} value={value.to_tag} placeholder="标签 ID，可选" spellCheck={false} className={mono} onChange={(e) => onChange({ to_tag: e.target.value })} />
            </Field>
          </FormGrid>
          <p className="-mt-2 text-[13px] text-faint">三项都留空时按 @all 发给应用可见范围内的所有人。</p>

          <FormGrid>
            <Field label="消息类型" htmlFor={`${id}-type`}>
              <NativeSelect id={`${id}-type`} value={value.msg_type} onChange={(e) => onChange({ msg_type: e.target.value as WecomConf['msg_type'] })}>
                <option value="text">文本（通用）</option>
                <option value="markdown">Markdown（仅企业微信客户端显示）</option>
                <option value="textcard">文本卡片（可点击跳转）</option>
              </NativeSelect>
            </Field>
            {value.msg_type === 'textcard' && (
              <Field label="卡片跳转地址" htmlFor={`${id}-card`}>
                <Input id={`${id}-card`} value={value.card_url} placeholder="https://你的域名/subscriptions" spellCheck={false} className={mono} onChange={(e) => onChange({ card_url: e.target.value })} />
              </Field>
            )}
          </FormGrid>

          <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-surface-2/50 p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" icon={<ShieldCheck className="size-3.5" />} loading={checking} onClick={check}>检查应用</Button>
              <span className="text-[13px] text-faint">用当前填写的内容拉取应用信息，不会发消息</span>
            </div>
            {agent && (
              <Notice tone="ok" title={<>应用连接成功：「{agent.name || '未命名'}」</>}>
                <span className="num">AgentId {agent.agentid ?? '—'} · 可见范围 {agent.users ?? 0} 个成员 / {agent.parties ?? 0} 个部门 / {agent.tags ?? 0} 个标签</span>
              </Notice>
            )}
          </div>
        </>
      )}

      <HelpBox title="企业微信配置说明">
        {mode === 'webhook' ? (
          <Steps items={[
            <>在企业微信里打开目标群 → 右上角「···」→ <b>群机器人</b> → <b>添加机器人</b>，起个名字（如 EasySub）。</>,
            <>复制生成的 <b>Webhook 地址</b>（形如 https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=xxx）粘贴到上方。</>,
            <>打开右上角开关、保存，再点 <b>测试</b>，群里收到消息即成功。群机器人不需要管理员权限，也不受可见范围和 IP 白名单限制。</>,
          ]} />
        ) : (
          <div className="flex flex-col gap-3">
            <Steps items={[
              <>登录 <b>企业微信管理后台</b>（work.weixin.qq.com）→ <b>我的企业 → 企业信息</b>，复制页面底部的 <b>企业ID</b>。</>,
              <>进入 <b>应用管理 → 应用 → 自建</b>，点「创建应用」，<b>可见范围</b>选要收提醒的成员或部门。</>,
              <>打开刚创建的应用，把 <b>AgentId</b> 和 <b>Secret</b> 填到上方（查看 Secret 时验证码会发到企业微信 / 微信里）。</>,
              <><b>接收成员</b>填 <b>@all</b> 即发给可见范围内所有人；也可以填成员 <b>UserID</b>，多个用 <b>|</b> 分隔。部门、标签同理。</>,
              <>想直接在<b>微信</b>里收提醒：<b>我的企业 → 微信插件</b>，用微信扫码关注即可，不用装企业微信。</>,
              <>填好后先点 <b>检查应用</b>（会返回应用名和可见范围），再点 <b>测试</b> 发一条真实消息，确认能收到后保存。</>,
            ]} />
            <Notice tone="soon">
              2022 年 6 月之后创建的自建应用有 IP 限制：到「应用 → 企业可信IP」把本服务器的公网出口 IP 加进白名单。出口 IP 不固定或服务器在境外时，用下面的反代 / 中转方案，并把地址填进「API 代理」。
            </Notice>
            <div className="min-w-0">
              <div className="font-medium text-fg">Nginx 反代示例</div>
              <CodeBlock>{NGINX}</CodeBlock>
              <div className="font-medium text-fg">Docker socat 中转示例</div>
              <p className="mt-1 text-muted">配合 hosts 把 qyapi.weixin.qq.com 指向该服务器；下例映射到 8543 端口，则「API 代理」填 https://qyapi.weixin.qq.com:8543。</p>
              <CodeBlock>{SOCAT}</CodeBlock>
            </div>
            <p className="text-muted">Token 和 EncodingAESKey 只用于企业微信「接收消息」回调，这里只做单向推送，不需要填。</p>
          </div>
        )}
        <a
          href="https://github.com/guyue2005/CMSHelp/wiki/8.%E6%B6%88%E6%81%AF%E9%85%8D%E7%BD%AE"
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg"
        >
          字段与思路参考：CMSHelp Wiki · 消息配置 <ExternalLink className="size-3" />
        </a>
      </HelpBox>
    </div>
  )
}
