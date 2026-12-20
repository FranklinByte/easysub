// 字段较少的渠道：飞书、QQ、PushPlus、Server酱、钉钉、Discord、Slack、ntfy、Gotify。
import { useId } from 'react'
import { Field, Input, NativeSelect } from '@/components/ui/Field'
import { FormGrid, HelpBox, NumberInput, SecretInput, Steps } from '../fields'
import type { ChannelFormProps } from './shared'

const mono = 'font-mono text-[13px]'

export function FeishuForm({ value, saved, onChange }: ChannelFormProps<'feishu'>) {
  const id = useId()
  return (
    <div className="flex flex-col gap-4">
      <FormGrid>
        <Field label="App ID" htmlFor={`${id}-app`}>
          <Input id={`${id}-app`} value={value.app_id} placeholder="cli_xxxx" spellCheck={false} className={mono} onChange={(e) => onChange({ app_id: e.target.value })} />
        </Field>
        <Field label="App Secret" htmlFor={`${id}-secret`}>
          <SecretInput id={`${id}-secret`} value={value.app_secret} saved={saved.app_secret} placeholder="应用凭证中的 App Secret" onChange={(v) => onChange({ app_secret: v })} />
        </Field>
      </FormGrid>
      <Field label="群聊 Chat ID" htmlFor={`${id}-chats`} hint="飞书群聊的 Chat ID（oc_xxxx），可在飞书开放平台获取；多个群用逗号分隔。">
        <Input id={`${id}-chats`} value={value.chat_ids} placeholder="oc_xxxx，多个用逗号分隔" spellCheck={false} className={mono} onChange={(e) => onChange({ chat_ids: e.target.value })} />
      </Field>
      <HelpBox title="飞书机器人怎么配置">
        <Steps items={[
          <>在<b>飞书开放平台</b>创建企业自建应用，开启<b>机器人</b>能力，并开通「以应用身份发消息」权限。</>,
          <>在「凭证与基础信息」复制 <b>App ID</b> 和 <b>App Secret</b> 填到上方。</>,
          <>把机器人拉进要接收提醒的群，再把群的 <b>Chat ID</b> 填进来。</>,
        ]} />
      </HelpBox>
    </div>
  )
}

export function QQForm({ value, saved, onChange }: ChannelFormProps<'qq'>) {
  const id = useId()
  return (
    <div className="flex flex-col gap-4">
      <FormGrid>
        <Field label="App ID" htmlFor={`${id}-app`}>
          <Input id={`${id}-app`} value={value.app_id} placeholder="QQ 机器人 App ID" spellCheck={false} className={mono} onChange={(e) => onChange({ app_id: e.target.value })} />
        </Field>
        <Field label="App Secret" htmlFor={`${id}-secret`}>
          <SecretInput id={`${id}-secret`} value={value.app_secret} saved={saved.app_secret} placeholder="机器人 App Secret" onChange={(v) => onChange({ app_secret: v })} />
        </Field>
      </FormGrid>
      <FormGrid>
        <Field label="群聊 OpenID" htmlFor={`${id}-groups`}>
          <Input id={`${id}-groups`} value={value.group_ids} placeholder="多个用逗号分隔" spellCheck={false} className={mono} onChange={(e) => onChange({ group_ids: e.target.value })} />
        </Field>
        <Field label="私聊 OpenID" htmlFor={`${id}-users`}>
          <Input id={`${id}-users`} value={value.user_ids} placeholder="多个用逗号分隔" spellCheck={false} className={mono} onChange={(e) => onChange({ user_ids: e.target.value })} />
        </Field>
      </FormGrid>
      <p className="-mt-1 text-[12px] text-faint">先给机器人发一条消息，再到「实时日志」里查看 OpenID 填进来；机器人只会推送到这里填写的会话。群聊和私聊至少填一个。</p>
    </div>
  )
}

export function PushplusForm({ value, saved, onChange }: ChannelFormProps<'pushplus'>) {
  const id = useId()
  return (
    <div className="flex flex-col gap-4">
      <Field label="Token" htmlFor={`${id}-token`} hint="登录 pushplus.plus，在「一对一推送」页面复制你的用户 Token。">
        <SecretInput id={`${id}-token`} value={value.token} saved={saved.token} placeholder="PushPlus 用户 Token" onChange={(v) => onChange({ token: v })} />
      </Field>
      <FormGrid>
        <Field label="群组编码（可选）" htmlFor={`${id}-topic`} hint="填了就发给这个群组，不填只发给自己。">
          <Input id={`${id}-topic`} value={value.topic} placeholder="群组编码" spellCheck={false} onChange={(e) => onChange({ topic: e.target.value })} />
        </Field>
        <Field label="发送渠道" htmlFor={`${id}-channel`}>
          <NativeSelect id={`${id}-channel`} value={value.channel} onChange={(e) => onChange({ channel: e.target.value })}>
            <option value="wechat">微信公众号（wechat）</option>
            <option value="mail">邮件（mail）</option>
            <option value="webhook">第三方 Webhook（webhook）</option>
            <option value="cp">企业微信应用（cp）</option>
          </NativeSelect>
        </Field>
      </FormGrid>
    </div>
  )
}

export function ServerchanForm({ value, saved, onChange }: ChannelFormProps<'serverchan'>) {
  const id = useId()
  return (
    <Field label="SendKey" htmlFor={`${id}-key`} hint="在 sct.ftqq.com 登录后获取 SendKey（Server酱·Turbo）。">
      <SecretInput id={`${id}-key`} value={value.sendkey} saved={saved.sendkey} placeholder="SCT……" onChange={(v) => onChange({ sendkey: v })} />
    </Field>
  )
}

export function DingtalkForm({ value, saved, onChange }: ChannelFormProps<'dingtalk'>) {
  const id = useId()
  return (
    <div className="flex flex-col gap-4">
      <Field label="机器人 Webhook" htmlFor={`${id}-url`}>
        <Input id={`${id}-url`} value={value.url} placeholder="https://oapi.dingtalk.com/robot/send?access_token=…" spellCheck={false} className={mono} onChange={(e) => onChange({ url: e.target.value })} />
      </Field>
      <Field label="加签密钥（可选）" htmlFor={`${id}-secret`} hint="钉钉群 → 智能群助手 → 添加自定义机器人。安全设置建议选「加签」，并把 SEC 开头的密钥填到这里。">
        <SecretInput id={`${id}-secret`} value={value.secret} saved={saved.secret} placeholder="SEC……" onChange={(v) => onChange({ secret: v })} />
      </Field>
    </div>
  )
}

export function DiscordForm({ value, onChange }: ChannelFormProps<'discord'>) {
  const id = useId()
  return (
    <Field label="Webhook URL" htmlFor={`${id}-url`} hint="频道设置 → 整合 → Webhook → 新建 Webhook → 复制 Webhook URL。">
      <Input id={`${id}-url`} value={value.url} placeholder="https://discord.com/api/webhooks/…" spellCheck={false} className={mono} onChange={(e) => onChange({ url: e.target.value })} />
    </Field>
  )
}

export function SlackForm({ value, onChange }: ChannelFormProps<'slack'>) {
  const id = useId()
  return (
    <Field label="Webhook URL" htmlFor={`${id}-url`} hint="Slack App → Incoming Webhooks → 添加到工作区 → 复制 Webhook URL。">
      <Input id={`${id}-url`} value={value.url} placeholder="https://hooks.slack.com/services/…" spellCheck={false} className={mono} onChange={(e) => onChange({ url: e.target.value })} />
    </Field>
  )
}

export function NtfyForm({ value, saved, onChange }: ChannelFormProps<'ntfy'>) {
  const id = useId()
  return (
    <div className="flex flex-col gap-4">
      <FormGrid>
        <Field label="服务器地址" htmlFor={`${id}-server`} hint="留空使用公共服务 https://ntfy.sh">
          <Input id={`${id}-server`} value={value.server} placeholder="https://ntfy.sh" spellCheck={false} className={mono} onChange={(e) => onChange({ server: e.target.value })} />
        </Field>
        <Field label="Topic" htmlFor={`${id}-topic`} hint="在 ntfy App 里订阅同名 Topic 即可收到推送">
          <Input id={`${id}-topic`} value={value.topic} placeholder="your-topic" spellCheck={false} className={mono} onChange={(e) => onChange({ topic: e.target.value })} />
        </Field>
      </FormGrid>
      <Field label="访问令牌（可选）" htmlFor={`${id}-token`} hint="自建服务开启了访问控制时才需要。公共 ntfy.sh 上的 Topic 任何人都能订阅，名字取复杂一些。">
        <SecretInput id={`${id}-token`} value={value.token} saved={saved.token} placeholder="tk_……" onChange={(v) => onChange({ token: v })} />
      </Field>
    </div>
  )
}

export function GotifyForm({ value, saved, onChange }: ChannelFormProps<'gotify'>) {
  const id = useId()
  return (
    <div className="flex flex-col gap-4">
      <FormGrid>
        <Field label="服务器地址" htmlFor={`${id}-server`}>
          <Input id={`${id}-server`} value={value.server} placeholder="https://gotify.example.com" spellCheck={false} className={mono} onChange={(e) => onChange({ server: e.target.value })} />
        </Field>
        <Field label="App Token" htmlFor={`${id}-token`}>
          <SecretInput id={`${id}-token`} value={value.token} saved={saved.token} placeholder="在 Gotify 后台 Apps 里创建" onChange={(v) => onChange({ token: v })} />
        </Field>
      </FormGrid>
      <Field label="优先级" htmlFor={`${id}-prio`} hint="0–10，数值越大越醒目；留空为 5。" className="sm:max-w-48">
        <NumberInput id={`${id}-prio`} value={value.priority} min={0} max={10} placeholder="5" onChange={(v) => onChange({ priority: v })} />
      </Field>
    </div>
  )
}
