import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { api, request, tokens } from '@/api/client'
import { qk, useMe } from '@/api/hooks'
import type { RegisterResult, TokenOut, User, UserUpdate } from '@/api/types'

interface AuthValue {
  user: User | undefined
  loading: boolean
  loggedIn: boolean
  /** 有登录信息，但服务器现在连不上：别退出登录，给「重试」 */
  offline: boolean
  retry: () => void
  login: (username: string, password: string, otp?: string) => Promise<void>
  register: (username: string, email: string, password: string) => Promise<RegisterResult>
  logout: () => void
  updateMe: (patch: UserUpdate) => Promise<User>
  acceptSession: (t: TokenOut) => void
}

const Ctx = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  // 登录状态要放在 React 状态里：登录成功后立刻重新渲染，路由守卫才能马上看到已登录
  const [hasToken, setHasToken] = useState(() => !!tokens.access)
  const me = useMe(hasToken)

  const acceptSession = useCallback((t: TokenOut) => {
    tokens.set(t.access_token, t.refresh_token)
    setHasToken(true)
  }, [])

  const login = useCallback(async (username: string, password: string, otp?: string) => {
    const form: Record<string, string> = { username, password }
    if (otp) form.otp = otp
    const t = await request<TokenOut>('/api/auth/login', { method: 'POST', form })
    tokens.set(t.access_token, t.refresh_token)
    const u = await api.get<User>('/api/auth/me')
    qc.setQueryData(qk.me, u)
    setHasToken(true)
  }, [qc])

  const register = useCallback(async (username: string, email: string, password: string) => {
    const r = await api.post<RegisterResult | null>('/api/auth/register', { username, email, password })
    return r || { status: 'ok' as const }
  }, [])

  const logout = useCallback(() => {
    tokens.clear()
    setHasToken(false)
    qc.clear()
    location.assign('/login')
  }, [qc])

  const updateMe = useCallback(async (patch: UserUpdate) => {
    const u = await api.patch<User>('/api/me', patch)
    qc.setQueryData(qk.me, u)
    return u
  }, [qc])

  const value: AuthValue = {
    user: me.data,
    loading: hasToken && me.isLoading,
    loggedIn: hasToken && !!me.data,
    offline: hasToken && !me.data && me.isError && !!tokens.access,
    retry: () => { void me.refetch() },
    login,
    register,
    logout,
    updateMe,
    acceptSession,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth must be used inside AuthProvider')
  return v
}
