// 与后端 backend/app/schemas.py 对应的类型。日期都是 'YYYY-MM-DD' 字符串，时间是 ISO 字符串。

export type Cycle = 'day' | 'week' | 'month' | 'year'
export type BillingType = 'recurring' | 'one_time'

export interface User {
  id: number
  username: string
  email: string
  is_admin: boolean
  is_active: boolean
  insecure_default_password: boolean
  locale: string
  theme: string
  base_currency: string
  category_order: number[] | null
  telegram_enabled: boolean
  telegram_bot_token: string | null
  telegram_chat_id: string | null
  telegram_admin_id: string | null
  telegram_api_base: string | null
  telegram_proxy: string | null
  monthly_budget: number | null
  notify_settings: Record<string, unknown> | null
  totp_enabled: boolean
}

export type UserUpdate = Partial<Pick<User,
  'locale' | 'theme' | 'base_currency' | 'category_order' | 'telegram_enabled' | 'telegram_bot_token' |
  'telegram_chat_id' | 'telegram_admin_id' | 'telegram_api_base' | 'telegram_proxy' | 'monthly_budget' | 'notify_settings'>>

export interface TokenOut {
  access_token: string
  refresh_token: string
  token_type: string
}

export interface RegisterResult {
  status?: 'ok' | 'verify' | 'pending'
  message?: string
}

export interface Category {
  id: number
  name: string
  icon: string | null
  color: string | null
  sort: number
  is_system: boolean
}

export interface PaymentMethod {
  id: number
  name: string
  icon: string | null
  is_system: boolean
}

export interface Currency {
  code: string
  name: string
  symbol: string
  is_custom: boolean
}

export interface Bundle {
  id: number
  name: string
  note: string | null
}

export interface Subscription {
  id: number
  name: string
  plan: string | null
  icon: string | null
  url: string | null
  notes: string | null
  remark: string | null
  ipv4: string | null
  ipv6: string | null
  category_id: number | null
  payment_method_id: number | null
  bundle_id: number | null
  amount: number
  currency: string
  billing_type: BillingType
  cycle: Cycle
  cycle_count: number
  billing_anchor_day: number | null
  start_date: string
  next_renewal_date: string | null
  end_date: string | null
  last_renewed_at: string | null
  is_active: boolean
  auto_renew: boolean
  show_in_calendar: boolean
  sort: number
  family_members: string[] | null
  /** 提前几天提醒，逗号分隔，例如 "7,3,1" */
  remind_days_before: string
  trial_end: string | null
  cancel_by: string | null
  card_last4: string | null
  card_expiry: string | null
  created_at: string
  /** 折算成基准货币后的金额（部分接口才有） */
  amount_in_base?: number | null
}

/** 新建/修改订阅时提交的字段 */
export type SubscriptionInput = Partial<Omit<Subscription, 'id' | 'created_at' | 'last_renewed_at' | 'sort' | 'amount_in_base'>> & { name?: string }

export interface Dashboard {
  base_currency: string
  month_spend: number
  year_spend: number
  active_count: number
  monthly_budget: number | null
  upcoming: Subscription[]
  recent: Subscription[]
}

export interface Insights {
  base_currency: string
  monthly_total: number
  breakdown: { category: string; monthly: number; percent: number }[]
}

export interface AdminUser {
  id: number
  username: string
  email: string
  is_admin: boolean
  is_active: boolean
  email_verified: boolean
  is_approved: boolean
  created_at: string
  subscription_count: number
}

export interface Health {
  status: string
  configured: boolean
  version: string
  sync_protocol: number
}
