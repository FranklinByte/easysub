// 与后端 backend/app/schemas.py 对应的类型。日期都是 'YYYY-MM-DD' 字符串，时间是 ISO 字符串。

export type Cycle = 'day' | 'week' | 'month' | 'year'
/** collect = 只收款：自己不用付钱，只向车友收（如代付的上网费） */
export type BillingType = 'recurring' | 'one_time' | 'collect'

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
  /** 商家（本 fork） */
  vendor: string | null
  /** 国家/地区：通常是两位代码（JP、US…），也可能是自填文字，用 components/CountryTag 或 lib/countries 的 countryName() 显示 */
  country: string | null
  /** 订阅时间：用户手动填写的开通日期，续费不会改动（本 fork） */
  subscribed_on: string | null
  /** 保号卡（本 fork）：号码 */
  phone_number?: string | null
  /** 保号方式；有值 = 这条订阅是一张保号卡。截止日 = next_renewal_date，每次延长 = cycle × cycle_count，每次费用 = amount */
  keep_action?: KeepAction | null
  /** 具体怎么做，例如「发 1 条短信到任意号码」 */
  keep_detail?: string | null
  /** 延期起算：today 从操作当天起算 / due 从原截止日顺延 */
  keep_from?: KeepFrom | null
  /** 过期后多少天号码会被回收 */
  grace_days?: number | null
  /** 卡内余额（手填，币种同 currency） */
  balance?: number | null
  balance_on?: string | null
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
  /** 在车的车友数（本 fork） */
  member_count?: number
  /** 空位数（本 fork） */
  vacant_count?: number
}

/** 新建/修改订阅时提交的字段 */
export type SubscriptionInput = Partial<Omit<Subscription, 'id' | 'created_at' | 'sort' | 'amount_in_base' | 'member_count' | 'vacant_count'>> & { name?: string }

// ---------- 保号卡与保号记录，本 fork 新增，接口见 backend/app/routers/keeps.py ----------
/** none = 永久有效，不用保号，也没有截止日 */
export type KeepAction = 'topup' | 'sms' | 'call' | 'data' | 'spend' | 'other' | 'none'
export type KeepFrom = 'today' | 'due'

export interface KeepLog {
  id: number
  subscription_id: number
  done_on: string
  action: KeepAction | null
  amount: number
  currency: string
  prev_due: string | null
  new_due: string | null
  /** 保号后的余额（当时填了才有） */
  balance: number | null
  note: string | null
  created_at: string
}

/** 一家运营商的保号规则，按国家 + 运营商对应到卡 */
export interface KeepRule {
  id: number
  country: string | null
  vendor: string
  /** 一句话：多久要做一次什么 */
  summary: string
  detail: string | null
  /** 规则出处 */
  url: string | null
  /** 哪天查的 */
  checked_on: string | null
}
export type KeepRuleInput = Omit<KeepRule, 'id'>

export interface KeepInput {
  /** 哪天做的，默认今天 */
  done_on?: string
  /** 默认按卡片的 keep_from */
  mode?: KeepFrom
  /** 默认按每次费用 */
  amount?: number
  /** 填了就更新卡内余额 */
  balance?: number | null
  note?: string
}

// ---------- 车友（合租成员）与收款记录，本 fork 新增，接口见 backend/app/routers/shares.py ----------
export interface ShareMember {
  id: number
  subscription_id: number
  name: string
  /** 联系方式备注，例如微信名 */
  contact: string | null
  /** 每期应缴金额 */
  amount: number
  currency: string
  cycle: Cycle
  cycle_count: number
  /** 下次缴费日 */
  next_due_date: string | null
  billing_anchor_day: number | null
  joined_on: string | null
  /** 提前几天提醒我去收，逗号分隔，默认 "3,1,0"；逾期后第 1、3、7 天及之后每 7 天自动再提醒 */
  remind_days_before: string
  /** false = 已下车 */
  is_active: boolean
  /** true = 空位：车位定好了价，还没人上车（没有缴费日、不提醒、不计入应收） */
  vacant: boolean
  notes: string | null
  sort: number
  created_at: string
  amount_in_base: number | null
  total_paid_in_base: number
  payment_count: number
  last_paid_on: string | null
}

export interface ShareMemberInput {
  name?: string
  contact?: string | null
  amount?: number
  /** 留空用母号的货币 */
  currency?: string | null
  cycle?: Cycle
  cycle_count?: number
  /** 新建时留空用母号的下次续费日 */
  next_due_date?: string | null
  joined_on?: string | null
  remind_days_before?: string
  is_active?: boolean
  vacant?: boolean
  notes?: string | null
  sort?: number
}

export interface SharePayment {
  id: number
  member_id: number
  amount: number
  currency: string
  paid_on: string
  prev_due_date: string | null
  new_due_date: string | null
  note: string | null
  created_at: string
}

/** POST /api/members/{id}/pay 的请求体 */
export interface SharePayInput {
  /** 留空按每期金额 */
  amount?: number | null
  /** 留空为今天 */
  paid_on?: string | null
  /** due：从原缴费日顺延一个周期（默认）；today：从今天起算 */
  mode?: 'due' | 'today'
  note?: string | null
}

export interface Dashboard {
  base_currency: string
  month_spend: number
  year_spend: number
  /** 在车车友每月车费合计 */
  month_income: number
  /** 车费 - 支出，正数是结余 */
  month_net: number
  /** 启用的通知渠道数；0 = 收不到任何提醒 */
  channels_enabled: number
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

/** 一次续费，见 backend/app/routers/renewals.py。source=auto 是自动扣款到期后自动顺延的 */
export interface RenewalLog {
  id: number
  subscription_id: number
  paid_on: string
  amount: number
  currency: string
  prev_due: string | null
  new_due: string | null
  source: 'manual' | 'auto'
  note: string | null
  created_at: string
}

export interface Cashflow {
  base_currency: string
  monthly_cost: number
  monthly_income: number
  monthly_net: number
  /** 按实际记录汇总，早的在前 */
  months: { month: string; paid: number; received: number; net: number }[]
}

export interface SetupStatus {
  configured: boolean
  config_present: boolean
  /** 还能不能注册：已有账号后默认关闭 */
  registration_open: boolean
}

export interface Rates {
  base: string
  updated_at: string | null
  rates: Record<string, number>
}

export interface ProjectTotals { cost: number; income: number; net: number }
export interface ProjectCost { id: number; name: string; monthly: number }

/** 各项目每月盈亏：同一个组合的订阅合成一个项目 */
export interface ProjectsReport {
  base_currency: string
  /** 有车友的项目，赚得多的在前 */
  projects: (ProjectTotals & { key: string; name: string; icon: string | null; sub_id: number; members: number; costs: ProjectCost[] })[]
  /** 没有车友分摊的订阅 */
  own: ProjectTotals & { costs: ProjectCost[] }
  /** 和 Cashflow 的 monthly_* 一致 */
  total: ProjectTotals
}

export interface OffsiteBackup {
  enabled: boolean
  has_password: boolean
  telegram_ready: boolean
  last_ok: string | null
  last_error: string | null
}
