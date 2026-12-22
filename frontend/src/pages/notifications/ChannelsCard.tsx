// 通知渠道：左边（手机上是首屏）渠道列表，右边选中渠道的表单。
import { Check, ChevronLeft, Send } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/misc'
import { Switch } from '@/components/ui/Switch'
import { cn } from '@/lib/cn'
import { CHANNELS, STATE_LABEL, STATE_SHORT, channelState, missingFields, type ChannelState } from './channels'
import { Notice } from './fields'
import { BarkForm } from './forms/BarkForm'
import { EmailForm } from './forms/EmailForm'
import {
  DingtalkForm, DiscordForm, FeishuForm, GotifyForm, NtfyForm, PushplusForm, QQForm, ServerchanForm, SlackForm,
} from './forms/simple'
import { TelegramForm } from './forms/TelegramForm'
import { WebhookForm } from './forms/WebhookForm'
import { WecomForm } from './forms/WecomForm'
import { CHANNEL_KEYS, type ChannelKey, type NotifyConfig } from './types'
import type { NotifyConfigApi } from './useNotifyConfig'

const stateText: Record<ChannelState, string> = { on: 'text-ok', incomplete: 'text-soon', ready: 'text-muted', empty: 'text-faint' }
const stateDot: Record<ChannelState, string> = { on: 'bg-ok', incomplete: 'bg-soon', ready: 'bg-line-strong', empty: 'border border-line-strong' }
const stateTone = { on: 'ok', incomplete: 'soon', ready: 'default', empty: 'muted' } as const

export function ChannelsCard({ cfg }: { cfg: NotifyConfigApi & { draft: NotifyConfig; saved: NotifyConfig } }) {
  const { saved } = cfg
  const [sel, setSel] = useState<ChannelKey>(() => CHANNEL_KEYS.find((k) => channelState(k, saved[k]) === 'on') ?? 'telegram')
  // 手机上先看列表，点进某个渠道再看表单
  const [mobileForm, setMobileForm] = useState(false)
  const topRef = useRef<HTMLDivElement>(null)

  const dirtyKeys = CHANNEL_KEYS.filter((k) => cfg.isDirty(k))
  const enabledCount = CHANNEL_KEYS.filter((k) => saved[k].enabled).length

  // 有未保存的修改时，关闭/刷新页面前提醒一下
  useEffect(() => {
    if (!dirtyKeys.length) return
    const h = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirtyKeys.length])

  const choose = (k: ChannelKey) => {
    setSel(k)
    setMobileForm(true)
    if (window.matchMedia('(max-width: 767px)').matches) {
      requestAnimationFrame(() => topRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
    }
  }

  return (
    <div ref={topRef} className="scroll-mt-20">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3">
          <div className="min-w-0">
            <h3 className="text-[15px] font-semibold text-fg">通知渠道</h3>
            <p className="mt-0.5 text-[14px] text-muted">
              {enabledCount ? `已启用 ${enabledCount} 个，提醒会同时发到所有已启用的渠道` : '还没有启用任何渠道，选一个常用的配置好并打开开关'}
            </p>
          </div>
          {dirtyKeys.length > 0 && (
            <Badge tone="soon" dot className="mt-0.5">
              {dirtyKeys.length === 1 ? `${CHANNELS[dirtyKeys[0]].name} 未保存` : `${dirtyKeys.length} 个渠道未保存`}
            </Badge>
          )}
        </div>

        <div className="border-t border-line md:grid md:grid-cols-[14.5rem_minmax(0,1fr)]">
          {/* 渠道列表 */}
          <nav aria-label="通知渠道" className={cn('p-3 md:border-r md:border-line md:bg-surface-2/30', mobileForm && 'hidden md:block')}>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-1 md:gap-0.5">
              {CHANNEL_KEYS.map((k) => (
                <ChannelItem
                  key={k}
                  k={k}
                  state={channelState(k, saved[k])}
                  active={k === sel}
                  dirty={cfg.isDirty(k)}
                  onClick={() => choose(k)}
                />
              ))}
            </div>
          </nav>

          {/* 选中渠道的表单 */}
          <section className={cn('@container min-w-0 flex-col', mobileForm ? 'flex' : 'hidden md:flex')}>
            <ChannelPanel key={sel} k={sel} cfg={cfg} onBack={() => setMobileForm(false)} />
          </section>
        </div>
      </Card>
    </div>
  )
}

function ChannelItem({ k, state, active, dirty, onClick }: { k: ChannelKey; state: ChannelState; active: boolean; dirty: boolean; onClick: () => void }) {
  const meta = CHANNELS[k]
  const Icon = meta.icon
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'true' : undefined}
      className={cn(
        'group flex min-w-0 items-center gap-2.5 rounded-[var(--radius-card)] border px-2.5 py-2 text-left transition-colors',
        active
          ? 'md:border-accent/40 md:bg-accent-soft border-line bg-surface-2'
          : 'border-line bg-surface-2/40 hover:bg-surface-2 md:border-transparent md:bg-transparent md:hover:bg-surface-2',
      )}
    >
      <span className={cn(
        'grid size-8 shrink-0 place-items-center rounded-lg transition-colors',
        state === 'on' ? 'bg-accent-soft text-accent-strong' : 'bg-surface-3 text-muted group-hover:text-soft',
      )}>
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block truncate text-[14px] font-medium', active ? 'text-fg' : 'text-soft group-hover:text-fg')}>{meta.name}</span>
        <span className={cn('mt-0.5 flex items-center gap-1.5 text-[12.5px] leading-none', stateText[state])}>
          <span className={cn('size-1.5 shrink-0 rounded-full', stateDot[state])} />
          <span className="truncate">{STATE_SHORT[state]}</span>
        </span>
      </span>
      {dirty && <span className="size-2 shrink-0 rounded-full bg-soon" title="有未保存的修改" aria-label="有未保存的修改" />}
    </button>
  )
}

function ChannelPanel({ k, cfg, onBack }: { k: ChannelKey; cfg: NotifyConfigApi & { draft: NotifyConfig; saved: NotifyConfig }; onBack: () => void }) {
  const { draft, saved, update } = cfg
  const meta = CHANNELS[k]
  const Icon = meta.icon
  const value = draft[k]
  const savedState = channelState(k, saved[k])
  const missing = missingFields(k, value)
  const dirty = cfg.isDirty(k)
  const saving = cfg.saving === k
  const testing = cfg.testing === k

  const save = () => cfg.saveChannel(k, value)
  const test = async () => {
    if (missing.length) { toast.error(`还缺少：${missing.join('、')}`); return }
    if (await cfg.testChannel(k, value)) {
      toast.success('测试通知已发送', { description: dirty ? '注意：当前修改还没有保存。' : '去看看有没有收到。' })
    }
  }

  return (
    <>
      <button type="button" onClick={onBack} className="flex items-center gap-1 px-4 pt-3 text-[14px] text-muted hover:text-fg md:hidden">
        <ChevronLeft className="size-4" />全部渠道
      </button>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-line px-5 pt-3 pb-4 md:pt-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className={cn('grid size-11 shrink-0 place-items-center rounded-[var(--radius-card)]', savedState === 'on' ? 'bg-accent-soft text-accent-strong' : 'bg-surface-3 text-soft')}>
            <Icon className="size-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-fg">{meta.name}</h3>
              <Badge tone={stateTone[savedState]} dot={savedState === 'on' || savedState === 'incomplete'}>{STATE_LABEL[savedState]}</Badge>
            </div>
            <p className="mt-0.5 text-[14px] text-muted">{meta.desc}</p>
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-card)] border border-line bg-surface-2 py-1.5 pr-2 pl-3">
          <span className="text-[14px] text-soft">启用</span>
          <Switch checked={value.enabled} onChange={(v) => update(k, { enabled: v })} />
        </label>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4 px-5 py-5">
        {value.enabled && missing.length > 0 && (
          <Notice tone="soon" title="已打开开关，但还不能发送">还缺少：{missing.join('、')}</Notice>
        )}
        <ChannelForm k={k} cfg={cfg} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-2/30 px-5 py-3">
        <div className="min-w-0 text-[13px]">
          {dirty ? (
            <span className="flex items-center gap-2 text-soon">
              <span className="size-1.5 rounded-full bg-soon" />有未保存的修改
              <button type="button" onClick={() => cfg.reset(k)} className="text-muted underline-offset-2 hover:text-fg hover:underline">撤销</button>
            </span>
          ) : (
            <span className="text-faint">{saved[k].enabled ? '已保存，提醒会推送到这里' : '已保存'}</span>
          )}
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <Button variant="outline" icon={<Send className="size-4" />} loading={testing} onClick={test} className="flex-1 justify-center sm:flex-none">
            发送测试
          </Button>
          <Button variant="primary" icon={<Check className="size-4" />} loading={saving} disabled={!dirty} onClick={save} className="flex-1 justify-center sm:flex-none">
            保存
          </Button>
        </div>
      </div>
    </>
  )
}

function ChannelForm({ k, cfg }: { k: ChannelKey; cfg: NotifyConfigApi & { draft: NotifyConfig; saved: NotifyConfig } }) {
  const { draft: d, saved: s, update } = cfg
  switch (k) {
    case 'telegram':
      return (
        <TelegramForm
          value={d.telegram}
          saved={s.telegram}
          onChange={(p) => update('telegram', p)}
          dirty={cfg.isDirty('telegram')}
          ensureSaved={() => cfg.saveChannel('telegram', d.telegram, { quiet: true })}
        />
      )
    case 'feishu': return <FeishuForm value={d.feishu} saved={s.feishu} onChange={(p) => update('feishu', p)} />
    case 'qq': return <QQForm value={d.qq} saved={s.qq} onChange={(p) => update('qq', p)} />
    case 'bark': return <BarkForm value={d.bark} saved={s.bark} onChange={(p) => update('bark', p)} />
    case 'email': return <EmailForm value={d.email} saved={s.email} onChange={(p) => update('email', p)} />
    case 'pushplus': return <PushplusForm value={d.pushplus} saved={s.pushplus} onChange={(p) => update('pushplus', p)} />
    case 'serverchan': return <ServerchanForm value={d.serverchan} saved={s.serverchan} onChange={(p) => update('serverchan', p)} />
    case 'wecom': return <WecomForm value={d.wecom} saved={s.wecom} onChange={(p) => update('wecom', p)} />
    case 'dingtalk': return <DingtalkForm value={d.dingtalk} saved={s.dingtalk} onChange={(p) => update('dingtalk', p)} />
    case 'discord': return <DiscordForm value={d.discord} saved={s.discord} onChange={(p) => update('discord', p)} />
    case 'slack': return <SlackForm value={d.slack} saved={s.slack} onChange={(p) => update('slack', p)} />
    case 'ntfy': return <NtfyForm value={d.ntfy} saved={s.ntfy} onChange={(p) => update('ntfy', p)} />
    case 'gotify': return <GotifyForm value={d.gotify} saved={s.gotify} onChange={(p) => update('gotify', p)} />
    case 'webhook': return <WebhookForm value={d.webhook} saved={s.webhook} onChange={(p) => update('webhook', p)} />
  }
}
