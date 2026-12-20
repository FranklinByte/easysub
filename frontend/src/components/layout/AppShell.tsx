import {
  BarChart3, Bell, CalendarDays, CarFront, LayoutDashboard, ListChecks, LogOut, MoreHorizontal, ScrollText, Settings, ShieldAlert, Smartphone, Users,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { useAuth } from '@/auth/AuthContext'
import { Dialog } from '@/components/ui/Dialog'
import { cn } from '@/lib/cn'

interface NavItem { to: string; label: string; icon: ReactNode; tab?: boolean; admin?: boolean }

const NAV: NavItem[] = [
  { to: '/dashboard', label: '仪表盘', icon: <LayoutDashboard />, tab: true },
  { to: '/subscriptions', label: '订阅', icon: <ListChecks />, tab: true },
  { to: '/carpool', label: '车队', icon: <CarFront />, tab: true },
  { to: '/sims', label: '保号', icon: <Smartphone />, tab: true },
  { to: '/calendar', label: '日历', icon: <CalendarDays />, tab: true },
  { to: '/reports', label: '报表', icon: <BarChart3 /> },
  { to: '/notifications', label: '通知', icon: <Bell /> },
  { to: '/logs', label: '日志', icon: <ScrollText /> },
  { to: '/settings', label: '设置', icon: <Settings /> },
  { to: '/users', label: '用户管理', icon: <Users />, admin: true },
]

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div className="grid size-8 place-items-center rounded-[10px] bg-gradient-to-br from-accent to-emerald-700 shadow-[0_6px_16px_-6px_rgb(16_185_129/0.7)]">
        <svg viewBox="0 0 24 24" className="size-[18px] text-on-accent" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          <path d="M5 12h9" /><path d="M5 7h14" opacity=".55" /><path d="M5 17h5" opacity=".55" />
        </svg>
      </div>
      <div className="leading-tight">
        <div className="text-[15px] font-semibold tracking-tight text-fg">省心订阅</div>
        <div className="text-[11px] text-faint">续费不再漏掉</div>
      </div>
    </div>
  )
}

function SideLink({ item }: { item: NavItem }) {
  return (
    <NavLink
      to={item.to}
      className={({ isActive }) =>
        cn(
          'group flex h-9 items-center gap-3 rounded-[10px] px-3 text-[13.5px] transition-colors [&>svg]:size-[18px]',
          isActive ? 'bg-accent-soft text-accent-strong' : 'text-muted hover:bg-surface-3 hover:text-fg',
        )
      }
    >
      {item.icon}
      <span>{item.label}</span>
    </NavLink>
  )
}

export function AppShell() {
  const { user, logout } = useAuth()
  const items = NAV.filter((n) => !n.admin || user?.is_admin)
  const [more, setMore] = useState(false)
  const loc = useLocation()

  return (
    <div className="min-h-dvh lg:pl-60">
      {/* 桌面侧边栏 */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-surface/70 backdrop-blur-xl lg:flex">
        <Link to="/dashboard" className="px-5 pt-5 pb-6"><Logo /></Link>
        <nav className="flex flex-1 flex-col gap-0.5 px-3" aria-label="主导航">
          {items.map((it) => <SideLink key={it.to} item={it} />)}
        </nav>
        <div className="border-t border-line p-3">
          <div className="flex items-center gap-3 rounded-[10px] px-2 py-2">
            <div className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-3 text-[13px] font-semibold text-soft">
              {(user?.username || '?').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-medium text-fg">{user?.username}</div>
              <div className="text-[11px] text-faint">{user?.is_admin ? '管理员' : '成员'}</div>
            </div>
            <button onClick={logout} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-3 hover:text-fg" aria-label="退出登录" title="退出登录">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* 手机顶栏 */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-bg/80 px-4 backdrop-blur-xl lg:hidden">
        <Link to="/dashboard"><Logo /></Link>
      </header>

      <main className="mx-auto w-full max-w-[1400px] px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-8 lg:pb-12">
        {user?.insecure_default_password && (
          <Link to="/settings" className="mb-5 flex items-center gap-2 rounded-xl border border-late/30 bg-late-soft px-4 py-3 text-[13px] text-late">
            <ShieldAlert className="size-4 shrink-0" /> 当前账号还在用默认密码，请尽快到设置里修改。
          </Link>
        )}
        <Outlet />
      </main>

      {/* 手机底部标签栏 */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-line bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden" aria-label="底部导航">
        {items.filter((i) => i.tab).map((it) => (
          <NavLink key={it.to} to={it.to} className={({ isActive }) => cn('flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] [&>svg]:size-5', isActive ? 'text-accent-strong' : 'text-muted')}>
            {it.icon}
            {it.label}
          </NavLink>
        ))}
        <button onClick={() => setMore(true)} className={cn('flex h-14 flex-col items-center justify-center gap-0.5 text-[11px]', items.some((i) => !i.tab && loc.pathname.startsWith(i.to)) ? 'text-accent-strong' : 'text-muted')}>
          <MoreHorizontal className="size-5" />
          更多
        </button>
      </nav>
      <Dialog open={more} onOpenChange={setMore} title="更多" size="sm">
        <div className="flex flex-col gap-1" onClick={() => setMore(false)}>
          {items.filter((i) => !i.tab).map((it) => <SideLink key={it.to} item={it} />)}
          <button onClick={logout} className="flex h-9 items-center gap-3 rounded-[10px] px-3 text-[13.5px] text-late hover:bg-late-soft">
            <LogOut className="size-[18px]" /> 退出登录
          </button>
        </div>
      </Dialog>
    </div>
  )
}
