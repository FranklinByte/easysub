import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as RTooltip from '@radix-ui/react-tooltip'
import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { Toaster } from 'sonner'
import { ApiError } from '@/api/client'
import { useCurrencies } from '@/api/hooks'
import { AuthProvider, useAuth } from '@/auth/AuthContext'
import { AppShell } from '@/components/layout/AppShell'
import { ConfirmProvider } from '@/components/ui/Dialog'
import { Skeleton } from '@/components/ui/misc'
import { setCurrencySymbols } from '@/lib/format'
import LoginPage from '@/pages/Login'

const Dashboard = lazy(() => import('@/pages/Dashboard'))
const Subscriptions = lazy(() => import('@/pages/subscriptions/SubscriptionsPage'))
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
      <Skeleton className="h-8 w-48" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div>
      <Skeleton className="h-72" />
    </div>
  )
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { loggedIn, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <div className="p-8"><PageFallback /></div>
  if (!loggedIn) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  return <>{children}</>
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  if (user && !user.is_admin) return <Navigate to="/dashboard" replace />
  return <>{children}</>
}

/** 拿到货币列表后登记货币符号，金额格式化时用 */
function CurrencySymbols() {
  const { loggedIn } = useAuth()
  const q = useCurrencies()
  useEffect(() => { if (loggedIn && q.data) setCurrencySymbols(q.data) }, [loggedIn, q.data])
  return null
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RTooltip.Provider delayDuration={250}>
        <BrowserRouter>
          <AuthProvider>
            <ConfirmProvider>
              <Suspense fallback={<div className="p-8"><PageFallback /></div>}>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/setup" element={<Setup />} />
                  <Route element={<RequireAuth><CurrencySymbolsGate /><AppShell /></RequireAuth>}>
                    <Route index element={<Navigate to="/dashboard" replace />} />
                    <Route path="dashboard" element={<Suspense fallback={<PageFallback />}><Dashboard /></Suspense>} />
                    <Route path="subscriptions" element={<Suspense fallback={<PageFallback />}><Subscriptions /></Suspense>} />
                    <Route path="calendar" element={<Suspense fallback={<PageFallback />}><Calendar /></Suspense>} />
                    <Route path="reports" element={<Suspense fallback={<PageFallback />}><Reports /></Suspense>} />
                    <Route path="notifications" element={<Suspense fallback={<PageFallback />}><Notifications /></Suspense>} />
                    <Route path="logs" element={<Suspense fallback={<PageFallback />}><Logs /></Suspense>} />
                    <Route path="settings" element={<Suspense fallback={<PageFallback />}><Settings /></Suspense>} />
                    <Route path="users" element={<RequireAdmin><Suspense fallback={<PageFallback />}><Users /></Suspense></RequireAdmin>} />
                  </Route>
                  <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
              </Suspense>
            </ConfirmProvider>
          </AuthProvider>
        </BrowserRouter>
        <Toaster
          theme="dark"
          position="top-center"
          toastOptions={{ style: { background: 'var(--color-surface-2)', border: '1px solid var(--color-line)', color: 'var(--color-fg)' } }}
        />
      </RTooltip.Provider>
    </QueryClientProvider>
  )
}

function CurrencySymbolsGate() {
  return <CurrencySymbols />
}
