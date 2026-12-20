// 报表接口的返回结构（backend/app/routers/reports.py）。
// 注意：/ranking 返回的 amount_in_base 是「折算后的月成本」，其它列表里是「折算后的单次金额」。
import type { BillingType } from '@/api/types'

export interface CategoryDetail {
  base_currency: string
  recurring: { category: string; count: number; monthly: number }[]
  one_time: { category: string; count: number; total: number }[]
  recurring_monthly_total: number
  one_time_total: number
}

export interface RecentPayment {
  id: number
  name: string
  plan: string | null
  remark: string | null
  icon: string | null
  category: string | null
  date: string
  amount: number
  currency: string
  amount_in_base: number
  billing_type: BillingType
}

export interface RecentPayments {
  base_currency: string
  items: RecentPayment[]
}

/** 后端给没有分类的订阅用的名字 */
export const UNCATEGORIZED = '未分类 / Uncategorized'
