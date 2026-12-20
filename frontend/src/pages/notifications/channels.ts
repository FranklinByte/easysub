// 渠道登记表：名称、图标、简介，以及「怎样算配置完整」的规则（和后端各 _send_xxx 的必填检查一致）。
import {
  Bell, BellRing, Bird, Building2, Gamepad2, Hash, Mail, Megaphone, MessageCircle,
  MessageSquarePlus, RadioTower, Send, Webhook, Zap, type LucideIcon,
} from 'lucide-react'
import type { ChannelKey, NotifyConfig } from './types'

export interface ChannelMeta {
  key: ChannelKey
  name: string
  /** 一句话说明，显示在表单标题下 */
  desc: string
  icon: LucideIcon
}

export const CHANNELS: Record<ChannelKey, ChannelMeta> = {
  telegram: { key: 'telegram', name: 'Telegram', desc: '通过 Telegram 机器人私聊或群组推送', icon: Send },
  feishu: { key: 'feishu', name: '飞书', desc: '飞书自建应用机器人，推送到指定群聊', icon: Bird },
  qq: { key: 'qq', name: 'QQ', desc: 'QQ 官方机器人，推送到群聊或私聊', icon: MessageCircle },
  bark: { key: 'bark', name: 'Bark', desc: 'iOS 推送 App，可同时推给多台设备', icon: BellRing },
  email: { key: 'email', name: '邮件', desc: '通过 SMTP 发送邮件提醒', icon: Mail },
  pushplus: { key: 'pushplus', name: 'PushPlus', desc: '推送加，可转发到微信、邮件、企业微信', icon: MessageSquarePlus },
  serverchan: { key: 'serverchan', name: 'Server酱', desc: 'Server酱·Turbo，推送到微信等', icon: Zap },
  wecom: { key: 'wecom', name: '企业微信', desc: '群机器人或自建应用，可在微信里接收', icon: Building2 },
  dingtalk: { key: 'dingtalk', name: '钉钉', desc: '钉钉群自定义机器人', icon: Megaphone },
  discord: { key: 'discord', name: 'Discord', desc: '频道 Webhook', icon: Gamepad2 },
  slack: { key: 'slack', name: 'Slack', desc: 'Incoming Webhook', icon: Hash },
  ntfy: { key: 'ntfy', name: 'ntfy', desc: '开源推送服务，可自建或用 ntfy.sh', icon: RadioTower },
  gotify: { key: 'gotify', name: 'Gotify', desc: '自建推送服务', icon: Bell },
  webhook: { key: 'webhook', name: 'Webhook', desc: '向任意地址 POST JSON，可签名、自定义请求头', icon: Webhook },
}

const has = (v: unknown) => typeof v === 'string' ? v.trim() !== '' : v !== null && v !== undefined
const anyUrl = (urls: string[]) => urls.some((u) => u.trim() !== '')

/** 发送前必须填的项，返回缺少的字段名（空数组 = 配置完整） */
export function missingFields<K extends ChannelKey>(key: K, c: NotifyConfig[K]): string[] {
  const out: string[] = []
  const need = (ok: boolean, label: string) => { if (!ok) out.push(label) }
  switch (key) {
    case 'telegram': {
      const t = c as NotifyConfig['telegram']
      need(has(t.bot_token), 'Bot Token'); need(has(t.chat_id), 'Chat ID'); break
    }
    case 'feishu': {
      const t = c as NotifyConfig['feishu']
      need(has(t.app_id), 'App ID'); need(has(t.app_secret), 'App Secret'); need(has(t.chat_ids), 'Chat IDs'); break
    }
    case 'qq': {
      const t = c as NotifyConfig['qq']
      need(has(t.app_id), 'App ID'); need(has(t.app_secret), 'App Secret')
      need(has(t.group_ids) || has(t.user_ids), '群聊或私聊 OpenID'); break
    }
    case 'bark': need(anyUrl((c as NotifyConfig['bark']).urls), '推送地址'); break
    case 'email': {
      const t = c as NotifyConfig['email']
      need(has(t.host), 'SMTP 主机'); need(has(t.from) || has(t.username), '发件人'); need(has(t.to), '收件人'); break
    }
    case 'pushplus': need(has((c as NotifyConfig['pushplus']).token), 'Token'); break
    case 'serverchan': need(has((c as NotifyConfig['serverchan']).sendkey), 'SendKey'); break
    case 'wecom': {
      const t = c as NotifyConfig['wecom']
      if (t.mode === 'app') { need(has(t.corp_id), '企业ID'); need(has(String(t.agent_id ?? '')), '应用ID'); need(has(t.secret), '应用Secret') }
      else need(has(t.url), '群机器人 Webhook')
      break
    }
    case 'dingtalk': need(has((c as NotifyConfig['dingtalk']).url), '机器人 Webhook'); break
    case 'discord': need(has((c as NotifyConfig['discord']).url), 'Webhook URL'); break
    case 'slack': need(has((c as NotifyConfig['slack']).url), 'Webhook URL'); break
    case 'ntfy': need(has((c as NotifyConfig['ntfy']).topic), 'Topic'); break
    case 'gotify': {
      const t = c as NotifyConfig['gotify']
      need(has(t.server), '服务器地址'); need(has(t.token), 'App Token'); break
    }
    case 'webhook': need(anyUrl((c as NotifyConfig['webhook']).urls), '目标 URL'); break
  }
  return out
}

export type ChannelState = 'on' | 'incomplete' | 'ready' | 'empty'

/** on 已启用 / incomplete 已启用但缺配置 / ready 已配置未启用 / empty 未配置 */
export function channelState<K extends ChannelKey>(key: K, c: NotifyConfig[K]): ChannelState {
  const complete = missingFields(key, c).length === 0
  if (c.enabled) return complete ? 'on' : 'incomplete'
  return complete ? 'ready' : 'empty'
}

export const STATE_LABEL: Record<ChannelState, string> = {
  on: '已启用',
  incomplete: '缺少配置',
  ready: '已配置 · 未启用',
  empty: '未配置',
}

/** 列表里用的短文案（窄屏两列时放得下） */
export const STATE_SHORT: Record<ChannelState, string> = {
  on: '已启用',
  incomplete: '缺少配置',
  ready: '未启用',
  empty: '未配置',
}
