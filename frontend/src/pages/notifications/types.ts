// 通知渠道配置的类型与默认值，和后端 backend/app/services/notify.py 的 _DEFAULTS 一一对应。
//
// 关于密钥：GET /api/notifications/config 返回的是解密后的明文，PUT 会用提交的内容整体替换
// （后端从默认值开始合并，没提交的字段会变回空）。所以保存时必须把「整份配置」原样带上，
// 没改动的密钥就是加载时拿到的值——界面上只是遮住显示，并不改变提交内容。

export interface TelegramConf { enabled: boolean; bot_token: string; chat_id: string; admin_id: string; api_base: string; proxy: string }
export interface FeishuConf { enabled: boolean; app_id: string; app_secret: string; chat_ids: string }
export interface QQConf { enabled: boolean; app_id: string; app_secret: string; group_ids: string; user_ids: string }
export interface BarkConf { enabled: boolean; urls: string[]; group: string; level: string; icon: string }
export interface EmailConf { enabled: boolean; host: string; port: number | null; ssl: boolean; username: string; password: string; from: string; to: string }
export interface PushplusConf { enabled: boolean; token: string; topic: string; channel: string }
export interface ServerchanConf { enabled: boolean; sendkey: string }
export interface WecomConf {
  enabled: boolean
  mode: 'webhook' | 'app'
  url: string
  corp_id: string
  agent_id: string
  secret: string
  proxy_base: string
  to_user: string
  to_party: string
  to_tag: string
  msg_type: 'text' | 'markdown' | 'textcard'
  card_url: string
}
export interface DingtalkConf { enabled: boolean; url: string; secret: string }
export interface DiscordConf { enabled: boolean; url: string }
export interface SlackConf { enabled: boolean; url: string }
export interface NtfyConf { enabled: boolean; server: string; topic: string; token: string }
export interface GotifyConf { enabled: boolean; server: string; token: string; priority: number | null }
export interface WebhookHeader { key: string; value: string }
export interface WebhookConf {
  enabled: boolean
  urls: string[]
  secret: string
  headers: WebhookHeader[]
  template: string
  timeout_ms: number | null
  max_retries: number | null
}

export interface NotifyConfig {
  telegram: TelegramConf
  feishu: FeishuConf
  qq: QQConf
  bark: BarkConf
  email: EmailConf
  pushplus: PushplusConf
  serverchan: ServerchanConf
  wecom: WecomConf
  dingtalk: DingtalkConf
  discord: DiscordConf
  slack: SlackConf
  ntfy: NtfyConf
  gotify: GotifyConf
  webhook: WebhookConf
}

export type ChannelKey = keyof NotifyConfig

/** 渠道顺序与旧界面、后端 CHANNELS 一致 */
export const CHANNEL_KEYS: ChannelKey[] = [
  'telegram', 'feishu', 'qq', 'bark', 'email', 'pushplus', 'serverchan',
  'wecom', 'dingtalk', 'discord', 'slack', 'ntfy', 'gotify', 'webhook',
]

export function defaultConfig(): NotifyConfig {
  return {
    telegram: { enabled: false, bot_token: '', chat_id: '', admin_id: '', api_base: '', proxy: '' },
    feishu: { enabled: false, app_id: '', app_secret: '', chat_ids: '' },
    qq: { enabled: false, app_id: '', app_secret: '', group_ids: '', user_ids: '' },
    bark: { enabled: false, urls: [], group: '', level: 'active', icon: '' },
    email: { enabled: false, host: '', port: 465, ssl: true, username: '', password: '', from: '', to: '' },
    pushplus: { enabled: false, token: '', topic: '', channel: 'wechat' },
    serverchan: { enabled: false, sendkey: '' },
    wecom: {
      enabled: false, mode: 'webhook', url: '',
      corp_id: '', agent_id: '', secret: '', proxy_base: '',
      to_user: '@all', to_party: '', to_tag: '', msg_type: 'text', card_url: '',
    },
    dingtalk: { enabled: false, url: '', secret: '' },
    discord: { enabled: false, url: '' },
    slack: { enabled: false, url: '' },
    ntfy: { enabled: false, server: 'https://ntfy.sh', topic: '', token: '' },
    gotify: { enabled: false, server: '', token: '', priority: 5 },
    webhook: { enabled: false, urls: [], secret: '', headers: [], template: '', timeout_ms: 5000, max_retries: 3 },
  }
}

/**
 * 把接口返回的配置补齐成完整结构（与旧界面 load() 相同：默认值打底、服务端值覆盖，
 * 数组字段保证是数组）。服务端多出来的字段原样保留，保存时一并带回。
 */
export function normalizeConfig(got: unknown): NotifyConfig {
  const base = defaultConfig() as unknown as Record<string, Record<string, unknown>>
  const src = (got && typeof got === 'object' ? got : {}) as Record<string, unknown>
  for (const k of CHANNEL_KEYS) {
    const sub = src[k]
    if (sub && typeof sub === 'object' && !Array.isArray(sub)) base[k] = { ...base[k], ...(sub as Record<string, unknown>) }
    if ('urls' in base[k] && !Array.isArray(base[k].urls)) base[k].urls = []
  }
  const wh = base.webhook
  wh.headers = Array.isArray(wh.headers)
    ? (wh.headers as unknown[]).map((h) => {
      const o = (h && typeof h === 'object' ? h : {}) as Record<string, unknown>
      return { ...o, key: String(o.key ?? ''), value: String(o.value ?? '') }
    })
    : []
  return base as unknown as NotifyConfig
}

/**
 * 保存一个渠道时提交的整份配置：已保存的配置（含明文密钥）原样带上，只把这个渠道换成草稿。
 * 后端 PUT 是整体替换，少带任何渠道或字段都会被重置为空。
 */
export function buildSavePayload<K extends ChannelKey>(saved: NotifyConfig, ch: K, value: NotifyConfig[K]): NotifyConfig {
  return { ...saved, [ch]: value }
}

export function cloneConfig<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

export function sameValue(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b)
}

/** GET /api/notifications/logs 的一行。channel 目前后端没有返回，返回了就显示。 */
export interface NotifyLog {
  id: number
  subscription_id: number
  days_before: number
  status: 'sent' | 'failed' | string
  message: string | null
  sent_at: string
  channel?: string | null
  /** 本版起每条记录都有；旧记录为空 */
  event_key?: string | null
  /** 前端合并后：这条消息里有几件事 */
  count?: number
}

/** 用户 notify_settings 中本页使用的字段（PATCH /api/me） */
export interface NotifyRules {
  quiet_start: string
  quiet_end: string
  digest_enabled: boolean
  digest_weekday: number
}

export interface SystemInfo {
  version: string
  server_time: string
  timezone: string
  reminder_scan_time: string
}
