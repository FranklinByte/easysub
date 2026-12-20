// 日志页的文本处理：动作中文名、时间格式、长 ID 高亮（点击复制）和关键字高亮
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { copyText } from '@/pages/settings/kit'

export interface LogItem {
  id: number
  user: string | null
  level: string
  action: string
  detail: string | null
  created_at: string
}

export const ACTION_LABEL: Record<string, string> = {
  'auth.login': '登录',
  'auth.register': '注册',
  'auth.verify_email': '验证邮箱',
  'auth.reset_password': '找回密码',
  'account.update': '修改资料',
  'account.password': '修改密码',
  'account.2fa_enable': '开启两步验证',
  'account.2fa_disable': '关闭两步验证',
  'account.token_create': '创建 API 令牌',
  'account.token_delete': '删除 API 令牌',
  'admin.user_create': '创建用户',
  'admin.user_approve': '审核通过',
  'admin.user_delete': '删除用户',
  'backup.import': '导入备份',
  'backup.export_all': '导出整站备份',
  'backup.import_all': '恢复整站备份',
  'backup.auto_run': '手动触发自动备份',
  'subscription.create': '新增订阅',
  'subscription.renew': '续费',
  'subscription.delete': '删除订阅',
  'subscription.import_csv': 'CSV 导入',
  'notify.config': '修改通知配置',
  'notify.test': '测试通知',
  'notify.wecom.check': '校验企业微信',
  'telegram.test': 'Telegram 测试',
}

export const GROUP_LABEL: Record<string, string> = {
  auth: '登录注册',
  account: '账号安全',
  admin: '用户管理',
  backup: '备份',
  subscription: '订阅',
  notify: '通知',
  telegram: 'Telegram',
}

export const groupOf = (action: string) => action.split('.')[0] || action

function parse(iso: string) {
  const d = new Date(iso.endsWith('Z') || /[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`)
  return Number.isNaN(d.getTime()) ? null : d
}
const p2 = (n: number) => String(n).padStart(2, '0')

/** 12-20 14:01:54（不是今年时带年份） */
export function logTime(iso: string) {
  const d = parse(iso)
  if (!d) return iso
  const now = new Date()
  const date = `${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
  const time = `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`
  return d.getFullYear() === now.getFullYear() ? `${date} ${time}` : `${d.getFullYear()}-${date} ${time}`
}

/** 14:01:54 */
export function clockTime(iso: string) {
  const d = parse(iso)
  return d ? `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}` : iso
}

/** 本地日期键，用来按天分组 */
export function dayKey(iso: string) {
  const d = parse(iso)
  return d ? d.toDateString() : iso.slice(0, 10)
}

/** 今天 / 昨天 / 12月18日 周五 */
export function dayLabel(iso: string) {
  const d = parse(iso)
  if (!d) return iso.slice(0, 10)
  const today = new Date()
  const yest = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return '今天'
  if (d.toDateString() === yest.toDateString()) return '昨天'
  const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
  const y = d.getFullYear() === today.getFullYear() ? '' : `${d.getFullYear()}年`
  return `${y}${d.getMonth() + 1}月${d.getDate()}日 ${wd}`
}

/** 整行纯文本，复制用 */
export function lineText(l: LogItem) {
  return `[${logTime(l.created_at)}] ${l.level.toUpperCase()} ${l.action}${l.user ? ` @${l.user}` : ''} ${l.detail || ''}`.trim()
}

// Telegram chat_id（可带负号，至少 6 位数字）、微信 OpenID（o 开头 28 位左右）、企业微信 UserID 等长 ID
const ID_RE = /(?<![\w.\-/])(-?\d{6,}|o[A-Za-z0-9_-]{20,40})(?![\w.\-/])/g

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function highlightKeyword(text: string, kw: string, keyBase: string): ReactNode[] {
  if (!kw) return [text]
  const re = new RegExp(`(${escapeRe(kw)})`, 'gi')
  return text.split(re).map((part, i) =>
    i % 2 === 1 ? <mark key={`${keyBase}-${i}`} className="rounded-sm bg-soon/25 px-0.5 text-fg">{part}</mark> : part,
  )
}

/** 把详情拆成普通文字 + 可点击复制的 ID */
export function renderDetail(text: string, kw: string): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let m: RegExpExecArray | null
  ID_RE.lastIndex = 0
  while ((m = ID_RE.exec(text))) {
    if (m.index > last) out.push(...highlightKeyword(text.slice(last, m.index), kw, `t${last}`))
    const id = m[0]
    out.push(
      <button
        key={`id${m.index}`}
        type="button"
        onClick={async () => { if (await copyText(id)) toast.success(`已复制 ${id}`); else toast.error('复制失败，请手动选中复制') }}
        title="点击复制"
        className="mx-0.5 inline rounded border border-info/30 bg-info-soft px-1 font-mono text-[12px] text-info transition-colors hover:border-info/60"
      >
        {id}
      </button>,
    )
    last = m.index + id.length
  }
  if (last < text.length) out.push(...highlightKeyword(text.slice(last), kw, `t${last}`))
  return out
}
