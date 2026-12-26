// 各页面共用的数据查询。页面专属的接口直接在页面里用 useQuery/useMutation + api 调用即可。
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type { Bundle, Category, Currency, Dashboard, KeepRule, PaymentMethod, Rates, SetupStatus, ShareMember, Subscription, User } from './types'

export const qk = {
  me: ['me'] as const,
  subscriptions: ['subscriptions'] as const,
  members: ['members'] as const,
  categories: ['categories'] as const,
  paymentMethods: ['payment-methods'] as const,
  currencies: ['currencies'] as const,
  rates: ['currencies', 'rates'] as const,
  bundles: ['bundles'] as const,
  keepRules: ['keep-rules'] as const,
  dashboard: ['dashboard'] as const,
}

export function useMe(enabled = true) {
  return useQuery({ queryKey: qk.me, queryFn: () => api.get<User>('/api/auth/me'), enabled, staleTime: 60_000 })
}

export function useSubscriptions() {
  return useQuery({ queryKey: qk.subscriptions, queryFn: () => api.get<Subscription[]>('/api/subscriptions') })
}

export function useCategories() {
  return useQuery({ queryKey: qk.categories, queryFn: () => api.get<Category[]>('/api/categories'), staleTime: 5 * 60_000 })
}

export function usePaymentMethods() {
  return useQuery({ queryKey: qk.paymentMethods, queryFn: () => api.get<PaymentMethod[]>('/api/payment-methods'), staleTime: 5 * 60_000 })
}

export function useCurrencies() {
  return useQuery({ queryKey: qk.currencies, queryFn: () => api.get<Currency[]>('/api/currencies'), staleTime: 10 * 60_000 })
}

/** 数据库装好没有、开不开放注册；登录前就能查 */
export function useSetupStatus() {
  return useQuery({ queryKey: ['setup-status'], queryFn: () => api.get<SetupStatus>('/api/setup/status'), staleTime: Infinity, retry: 1 })
}

/** 汇率（以系统基准货币中转）；updated_at 是这份汇率的发布时间 */
export function useRates(enabled = true) {
  return useQuery({ queryKey: qk.rates, queryFn: () => api.get<Rates>('/api/currencies/rates'), staleTime: 5 * 60_000, enabled })
}

export function useBundles() {
  return useQuery({ queryKey: qk.bundles, queryFn: () => api.get<Bundle[]>('/api/bundles'), staleTime: 5 * 60_000 })
}

/** 各家运营商的保号规则 */
export function useKeepRules() {
  return useQuery({ queryKey: qk.keepRules, queryFn: () => api.get<KeepRule[]>('/api/keep-rules'), staleTime: 5 * 60_000 })
}

/** 当前用户的全部车友（所有母号），页面自己按 subscription_id 分组 */
export function useMembers() {
  return useQuery({ queryKey: qk.members, queryFn: () => api.get<ShareMember[]>('/api/members') })
}

export function useDashboard() {
  return useQuery({ queryKey: qk.dashboard, queryFn: () => api.get<Dashboard>('/api/dashboard') })
}

/** 订阅有增删改后，刷新所有依赖订阅数据的查询 */
export function useInvalidateSubscriptionData() {
  const qc = useQueryClient()
  return () => {
    qc.invalidateQueries({ queryKey: qk.subscriptions })
    qc.invalidateQueries({ queryKey: qk.members })
    qc.invalidateQueries({ queryKey: qk.dashboard })
    qc.invalidateQueries({ queryKey: ['reports'] })
    qc.invalidateQueries({ queryKey: ['calendar'] })
  }
}
