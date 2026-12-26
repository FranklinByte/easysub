import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import * as RTooltip from '@radix-ui/react-tooltip'
import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { Toaster } from 'sonner'
import { ApiError, api } from '@/api/client'
import { useCurrencies, useSetupStatus } from '@/api/hooks'
import { AuthProvider, useAuth } from '@/auth/AuthContext'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { AppShell } from '@/components/layout/AppShell'
import { Button } from '@/components/ui/Button'
import { ConfirmProvider } from '@/components/ui/Dialog'
import { Skeleton } from '@/components/ui/misc'
import { setCurrencySymbols } from '@/lib/format'
import { useResolvedTheme } from '@/lib/theme'
import LoginPage from '@/pages/Login'

const Dashboard = lazy(() => import('@/pages/Dashboard'))
const Subscriptions = lazy(() => import('@/pages/subscriptions/SubscriptionsPage'))
const Carpool = lazy(() => import('@/pages/carpool/CarpoolPage'))
const Sims = lazy(() => import('@/pages/sims/SimsPage'))
const Calendar = lazy(() => import('@/pages/Calendar'))
const Reports = lazy(() => import('@/pages/Reports'))
const Notifications = lazy(() => import('@/pages/notifications/NotificationsPage'))
const Logs = lazy(() => import('@/pages/Logs'))
const Settings = lazy(() => import('@/pages/settings/SettingsPage'))
const Users = lazy(() => import('@/pages/Users'))
const Setup = lazy(() => import('@/pages/Setup'))

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
      refetchOnWindowFocus: false,
      staleTime: 15_000,
    },
  },
})

function PageFallback() {
  return (
    <div className="space-y-4">
      <div className="sign bleed mb-7 h-[132px]" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div>
      <Skeleton className="h-72" />
    </div>
  )
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { loggedIn, loading, offline, retry } = useAuth()
  const loc = useLocation()
  if (loading) return <div className="p-8"><PageFallback /></div>
  if (offline) {
    return (
      <div className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <h1 className="text-[26px] font-bold text-fg">服务器暂时连不上</h1>
          <p className="mt-2 mb-5 text-[15px] text-muted">登录还在，等一会儿再试就好。</p>
          <Button variant="primary" size="lg" onClick={retry}>重试</Button>
        </div>
      </div>
    )
  }
  if (!loggedIn) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  return <>{children}</>
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  if (user && !user.is_admin) return <Navigate to="/dashboard" replace />
  return <>{children}</>
}

/** 拿到货币列表后登记货币符号，金额格式化时用；登录后让后端在汇率过期时刷新一次（和旧版一样） */
function CurrencySymbols() {
  const { loggedIn } = useAuth()
  const q = useCurrencies()
  const qc = useQueryClient()
  useEffect(() => { if (loggedIn && q.data) setCurrencySymbols(q.data) }, [loggedIn, q.data])
  useEffect(() => {
    if (!loggedIn) return
    api.post<{ refreshed?: boolean }>('/api/currencies/rates/auto-refresh')
      .then((r) => { if (r?.refreshed) qc.invalidateQueries() })
      .catch(() => {})
  }, [loggedIn, qc])
  return null
}

/** 数据库还没配置（首次安装、且磁盘上没有配置文件）时，把除 /setup 以外的页面都引到安装向导 */
function SetupGate({ children }: { children: ReactNode }) {
  const loc = useLocation()
  const q = useSetupStatus()
  if (loc.pathname !== '/setup' && q.data && !q.data.configured && !q.data.config_present) {
    return <Navigate to="/setup" replace />
  }
  return <>{children}</>
}

function ThemedToaster() {
  const theme = useResolvedTheme()
  return (
    <Toaster theme={theme} position="top-center"
      toastOptions={{ style: { background: 'var(--color-surface)', border: '1px solid var(--color-line-strong)', color: 'var(--color-fg)', fontSize: 15 } }} />
  )
}

function RoutedBoundary({ children }: { children: ReactNode }) {
  const loc = useLocation()
  return <ErrorBoundary resetKey={loc.pathname + loc.search}>{children}</ErrorBoundary>
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RTooltip.Provider delayDuration={250}>
        <BrowserRouter>
          <AuthProvider>
            <ConfirmProvider>
              <RoutedBoundary>
              <Suspense fallback={<div className="p-8"><PageFallback /></div>}>
                <SetupGate>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/setup" element={<Setup />} />
                  <Route element={<RequireAuth><CurrencySymbolsGate /><AppShell /></RequireAuth>}>
                    <Route index element={<Navigate to="/dashboard" replace />} />
                    <Route path="dashboard" element={<Suspense fallback={<PageFallback />}><Dashboard /></Suspense>} />
                    <Route path="subscriptions" element={<Suspense fallback={<PageFallback />}><Subscriptions /></Suspense>} />
                    <Route path="carpool" element={<Suspense fallback={<PageFallback />}><Carpool /></Suspense>} />
                    <Route path="sims" element={<Suspense fallback={<PageFallback />}><Sims /></Suspense>} />
                    <Route path="calendar" element={<Suspense fallback={<PageFallback />}><Calendar /></Suspense>} />
                    <Route path="reports" element={<Suspense fallback={<PageFallback />}><Reports /></Suspense>} />
                    <Route path="notifications" element={<Suspense fallback={<PageFallback />}><Notifications /></Suspense>} />
                    <Route path="logs" element={<Suspense fallback={<PageFallback />}><Logs /></Suspense>} />
                    <Route path="settings" element={<Suspense fallback={<PageFallback />}><Settings /></Suspense>} />
                    <Route path="users" element={<RequireAdmin><Suspense fallback={<PageFallback />}><Users /></Suspense></RequireAdmin>} />
                  </Route>
                  <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
                </SetupGate>
              </Suspense>
              </RoutedBoundary>
            </ConfirmProvider>
          </AuthProvider>
        </BrowserRouter>
        <ThemedToaster />
      </RTooltip.Provider>
    </QueryClientProvider>
  )
}

function CurrencySymbolsGate() {
  return <CurrencySymbols />
}
