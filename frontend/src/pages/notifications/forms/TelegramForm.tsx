import { Bot, Hash, Megaphone, ScanSearch, User, Users } from 'lucide-react'
import { useId, useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { Badge } from '@/components/ui/misc'
import { FormGrid, HelpBox, Notice, SecretInput, Steps } from '../fields'
import type { ChannelFormProps } from './shared'

interface TgChat { id: number | string; type?: string; title?: string; username?: string; first_name?: string; last_name?: string }
interface TgUpdate {
  update_id: number
  message?: { chat?: TgChat }
  edited_message?: { chat?: TgChat }
  channel_post?: { chat?: TgChat }
  my_chat_member?: { chat?: TgChat }
}
interface TgBot { id: number; first_name?: string; username?: string; can_join_groups?: boolean }

const CHAT_TYPE: Record<string, string> = { private: '私聊', group: '群组', supergroup: '超级群组', channel: '频道' }

function chatName(c: TgChat) {
  if (c.title) return c.title
  const n = [c.first_name, c.last_name].filter(Boolean).join(' ')
  return n || (c.username ? `@${c.username}` : String(c.id))
}

function ChatIcon({ type }: { type?: string }) {
  const cls = 'size-4'
  if (type === 'private') return <User className={cls} />
  if (type === 'channel') return <Megaphone className={cls} />
  if (type === 'group' || type === 'supergroup') return <Users className={cls} />
  return <Hash className={cls} />
}

export function TelegramForm({ value, saved, onChange, dirty, ensureSaved }: ChannelFormProps<'telegram'> & {
  dirty: boolean
  /** 有未保存的修改时先保存（验证机器人、获取 Chat ID 走的是已保存的配置） */
  ensureSaved: () => Promise<boolean>
}) {
  const id = useId()
  const [busy, setBusy] = useState<'me' | 'updates' | null>(null)
  const [bot, setBot] = useState<TgBot | null>(null)
  const [chats, setChats] = useState<TgChat[] | null>(null)

  const run = async (kind: 'me' | 'updates') => {
    if (!value.bot_token.trim()) { toast.error('请先填写 Bot Token'); return }
    setBusy(kind)
    try {
      if (dirty) {
        if (!(await ensureSaved())) return
        toast.message('已先保存 Telegram 配置')
      }
      if (kind === 'me') {
        const r = await api.get<{ ok?: boolean; result?: TgBot; description?: string }>('/api/notifications/telegram/me')
        if (r.ok && r.result) setBot(r.result)
        else { setBot(null); toast.error(r.description || '机器人验证失败') }
      } else {
        const r = await api.get<{ ok?: boolean; result?: TgUpdate[]; description?: string }>('/api/notifications/telegram/updates')
        if (r.ok === false) { toast.error(r.description || '获取消息失败'); return }
        const seen = new Map<string, TgChat>()
        // 新消息在后面：倒序遍历，最新的会话排在最前
        for (const u of [...(r.result || [])].reverse()) {
          const c = u.message?.chat || u.edited_message?.chat || u.channel_post?.chat || u.my_chat_member?.chat
          if (c && c.id !== undefined && !seen.has(String(c.id))) seen.set(String(c.id), c)
        }
        const list = [...seen.values()]
        setChats(list)
        if (list.length && !value.chat_id.trim()) {
          onChange({ chat_id: String(list[0].id) })
          toast.success('已填入 Chat ID，记得保存')
        }
      }
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Field label="Bot Token" htmlFor={`${id}-token`}>
        <SecretInput id={`${id}-token`} value={value.bot_token} saved={saved.bot_token} placeholder="123456789:ABC-DEF…" onChange={(v) => onChange({ bot_token: v })} />
      </Field>
      <FormGrid>
        <Field label="Chat ID" htmlFor={`${id}-chat`} hint="接收提醒的会话；群组一般是 -100 开头">
          <Input id={`${id}-chat`} value={value.chat_id} placeholder="数字 ID，如 -1001234567890" spellCheck={false} className="num font-mono text-[14px]" onChange={(e) => onChange({ chat_id: e.target.value })} />
        </Field>
        <Field label="Admin ID（可选）" htmlFor={`${id}-admin`} hint="管理员的 Telegram 用户 ID">
          <Input id={`${id}-admin`} value={value.admin_id} placeholder="数字 ID" spellCheck={false} className="num font-mono text-[14px]" onChange={(e) => onChange({ admin_id: e.target.value })} />
        </Field>
      </FormGrid>

      {/* 绑定助手 */}
      <div className="rounded-[var(--radius-card)] border border-line bg-surface-2/50 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" icon={<Bot className="size-3.5" />} loading={busy === 'me'} disabled={!!busy} onClick={() => run('me')}>验证机器人</Button>
          <Button size="sm" icon={<ScanSearch className="size-3.5" />} loading={busy === 'updates'} disabled={!!busy} onClick={() => run('updates')}>获取 Chat ID</Button>
        </div>
        <p className="mt-2 text-[13px] text-faint">
          先在 Telegram 里给机器人发一条消息（群组里要 @ 它），再点「获取 Chat ID」。这两个操作使用已保存的配置，有未保存的修改会先自动保存。
        </p>
        {bot && (
          <Notice tone="ok" className="mt-3" title={<>机器人正常：{bot.username ? `@${bot.username}` : bot.first_name}</>}>
            {bot.first_name}{bot.can_join_groups === false ? ' · 已禁止加入群组' : ''}
          </Notice>
        )}
        {chats && chats.length === 0 && (
          <Notice tone="soon" className="mt-3" title="还没有收到任何消息">
            给机器人发一条消息后再试一次。如果机器人设置了 Webhook，这里读不到消息。
          </Notice>
        )}
        {chats && chats.length > 0 && (
          <div className="mt-3 flex flex-col gap-1.5">
            <div className="text-[13px] text-muted">最近和机器人对话的会话：</div>
            {chats.map((c) => {
              const cid = String(c.id)
              const current = value.chat_id.trim() === cid
              return (
                <div key={cid} className="flex min-w-0 items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-3 text-soft"><ChatIcon type={c.type} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] text-fg">{chatName(c)}</div>
                    <div className="num truncate font-mono text-[13px] text-muted">{CHAT_TYPE[c.type || ''] || c.type || '会话'} · {cid}</div>
                  </div>
                  {current
                    ? <Badge tone="accent">当前</Badge>
                    : <Button size="sm" variant="outline" onClick={() => onChange({ chat_id: cid })}>填入</Button>}
                </div>
              )
            })}
          </div>
        )}
      </div>

      <FormGrid>
        <Field label="API 反代地址（可选）" htmlFor={`${id}-base`} hint="服务器连不上 api.telegram.org 时填反代地址">
          <Input id={`${id}-base`} value={value.api_base} placeholder="https://api.telegram.org" spellCheck={false} className="font-mono text-[14px]" onChange={(e) => onChange({ api_base: e.target.value })} />
        </Field>
        <Field label="HTTP 代理（可选）" htmlFor={`${id}-proxy`} hint="也可以通过代理访问 Telegram">
          <Input id={`${id}-proxy`} value={value.proxy} placeholder="http://127.0.0.1:7890" spellCheck={false} className="font-mono text-[14px]" onChange={(e) => onChange({ proxy: e.target.value })} />
        </Field>
      </FormGrid>

      <HelpBox title="Telegram 机器人怎么配置">
        <Steps items={[
          <>在 Telegram 搜索 <b>@BotFather</b>，发送 <b>/newbot</b> 按提示创建机器人，复制它给的 <b>Bot Token</b> 填到上方。</>,
          <>打开你的机器人点 <b>Start</b> 或随便发一条消息；要发到群组，就把机器人拉进群并 @ 它说一句话。</>,
          <>点 <b>获取 Chat ID</b> 自动填入，保存后点 <b>测试</b>，收到消息就成功了。</>,
        ]} />
      </HelpBox>
    </div>
  )
}
