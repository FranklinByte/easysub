import {
  BellOff, CalendarDays, CarFront, ChartNoAxesColumn, ChevronDown, Ellipsis, ListChecks, LogOut, Monitor, Moon, Plus, ScrollText, Settings,
  ShieldAlert, Smartphone, Sun, TrainFront, Bell, Users,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useDashboard } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Menu, type MenuItem } from '@/components/ui/misc'
import { APP_NAME } from '@/lib/brand'
import { cn } from '@/lib/cn'
import { setThemePref, useThemePref, type ThemePref } from '@/lib/theme'

interface NavItem { to: string; label: string; icon: ReactNode; admin?: boolean }

/** 天天要用的放顶栏；手机底栏放前四个，其余进「更多」 */
const MAIN: NavItem[] = [
  { to: '/dashboard', label: '今天', icon: <TrainFront /> },
  { to: '/subscriptions', label: '订阅', icon: <ListChecks /> },
  { to: '/carpool', label: '车队', icon: <CarFront /> },
  { to: '/sims', label: '保号', icon: <Smartphone /> },
  { to: '/calendar', label: '日历', icon: <CalendarDays /> },
  { to: '/reports', label: '账目', icon: <ChartNoAxesColumn /> },
]
const MORE: NavItem[] = [
  { to: '/notifications', label: '通知', icon: <Bell /> },
  { to: '/settings', label: '设置', icon: <Settings /> },
  { to: '/logs', label: '日志', icon: <ScrollText /> },
  { to: '/users', label: '用户管理', icon: <Users />, admin: true },
]
const THEMES: { value: ThemePref; label: string; icon: ReactNode }[] = [
  { value: 'dark', label: '深色', icon: <Moon /> },
  { value: 'light', label: '浅色', icon: <Sun /> },
  { value: 'system', label: '跟随系统', icon: <Monitor /> },
]

/** 字标：站名牌的样子，黄条是「现在」 */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 text-[19px] font-bold whitespace-nowrap text-fg', className)}>
      <span className="grid h-7 w-[7px] rounded-[2px] bg-now" aria-hidden />
      {APP_NAME}
    </span>
  )
}

export function AppShell() {
  const { user, logout } = useAuth()
  const loc = useLocation()
  const go = useNavigate()
  const dash = useDashboard()
  const pref = useThemePref()
  const [more, setMore] = useState(false)
  const moreItems = MORE.filter((n) => !n.admin || user?.is_admin)
  const silent = dash.data?.channels_enabled === 0 && !loc.pathname.startsWith('/notifications')

  const quickNew: MenuItem[] = [
    { label: '添加订阅 / 服务器', icon: <ListChecks />, onSelect: () => go('/subscriptions?new=1') },
    { label: '新建车队 / 收款', icon: <CarFront />, onSelect: () => go('/carpool?new=1') },
    { label: '添加保号卡', icon: <Smartphone />, onSelect: () => go('/sims?new=1') },
  ]
  const account: (MenuItem | 'sep')[] = [
    ...moreItems.map((n) => ({ label: n.label, icon: n.icon, onSelect: () => go(n.to) })),
    'sep',
    ...THEMES.map((t) => ({ label: <span className={cn(pref === t.value && 'font-semibold text-fg')}>{t.label}{pref === t.value && ' ✓'}</span>, icon: t.icon, onSelect: () => setThemePref(t.value) })),
    'sep',
    { label: '退出登录', icon: <LogOut />, danger: true, onSelect: logout },
  ]

  return (
    <div className="min-h-dvh">
      <div className="sign sticky top-0 z-30">
        <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-7 px-4 sm:px-6 lg:h-16 lg:px-8">
          <Link to="/dashboard" aria-label={`${APP_NAME}，回到今天`}><Logo /></Link>
          <nav className="hidden h-full flex-1 items-stretch gap-1 lg:flex" aria-label="主导航">
            {MAIN.map((it) => (
              <NavLink
                key={it.to}
                to={it.to}
                className={({ isActive }) => cn(
                  'relative flex items-center px-3.5 text-[16px] transition-colors after:absolute after:inset-x-3.5 after:bottom-0 after:h-[5px]',
                  isActive ? 'font-semibold text-fg after:bg-now' : 'text-muted hover:text-fg',
                )}
              >
                {it.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Menu
              items={quickNew}
              trigger={
                <Button variant="secondary" className="hidden sm:inline-flex" icon={<Plus className="size-4" />}>
                  新建<ChevronDown className="size-3.5 opacity-80" />
                </Button>
              }
            />
            <Menu
              items={account}
              trigger={
                <button className="hidden h-9 items-center gap-1.5 rounded-[var(--radius-ctl)] px-2.5 text-[15px] text-soft hover:bg-surface-3 lg:flex" aria-label="账号菜单">
                  {user?.username}<ChevronDown className="size-4" />
                </button>
              }
            />
            <Menu
              items={quickNew}
              trigger={
                <button aria-label="快速新建" className="grid size-10 place-items-center rounded-[var(--radius-ctl)] text-fg hover:bg-surface-3 sm:hidden">
                  <Plus className="size-6" />
                </button>
              }
            />
          </div>
        </div>
      </div>

      <main className="mx-auto w-full max-w-[1240px] px-4 pb-28 sm:px-6 lg:px-8 lg:pb-16">
        {user?.insecure_default_password && (
          <Link to="/settings" className="bleed flex items-center gap-2 bg-late-soft py-3 text-[15px] text-late">
            <ShieldAlert className="size-4 shrink-0" />当前账号还在用默认密码，请尽快到设置里修改。
          </Link>
        )}
        {silent && (
          <Link to="/notifications" className="bleed flex bg-now py-3 text-[15px] text-on-now">
            <span className="flex items-center gap-2.5"><BellOff className="size-[18px] shrink-0" /><span><b>现在收不到任何提醒。</b>还没有启用通知渠道，<span className="underline underline-offset-2">去接通</span></span></span>
          </Link>
        )}
        <Outlet />
      </main>

      {/* 手机底部标签栏 */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="底部导航">
        {MAIN.slice(0, 4).map((it) => (
          <NavLink key={it.to} to={it.to} className={({ isActive }) => cn('relative flex h-[60px] flex-col items-center justify-center gap-0.5 text-[13px] [&>svg]:size-[22px]', isActive ? 'font-semibold text-fg before:absolute before:inset-x-5 before:top-0 before:h-1 before:bg-now' : 'text-muted')}>
            {it.icon}{it.label}
          </NavLink>
        ))}
        <button onClick={() => setMore(true)} className={cn('relative flex h-[60px] flex-col items-center justify-center gap-0.5 text-[13px]', [...MAIN.slice(4), ...moreItems].some((i) => loc.pathname.startsWith(i.to)) ? 'font-semibold text-fg before:absolute before:inset-x-5 before:top-0 before:h-1 before:bg-now' : 'text-muted')}>
          <Ellipsis className="size-[22px]" />更多
        </button>
      </nav>
      <Dialog open={more} onOpenChange={setMore} title={user?.username || '更多'} size="sm">
        <div onClick={() => setMore(false)}>
          {[...MAIN.slice(4), ...moreItems].map((it) => (
            <NavLink key={it.to} to={it.to} className={({ isActive }) => cn('flex h-12 items-center gap-3.5 border-b border-line text-[16px] [&>svg]:size-5', isActive ? 'font-semibold text-fg' : 'text-soft')}>{it.icon}{it.label}</NavLink>
          ))}
        </div>
        <div className="flex items-center gap-2 py-4" role="radiogroup" aria-label="外观">
          {THEMES.map((t) => (
            <button key={t.value} role="radio" aria-checked={pref === t.value} onClick={() => setThemePref(t.value)}
              className={cn('flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-ctl)] border text-[14px] [&>svg]:size-4', pref === t.value ? 'border-fg font-semibold text-fg' : 'border-line text-muted')}>{t.icon}{t.label}</button>
          ))}
        </div>
        <button onClick={logout} className="flex h-12 w-full items-center gap-3.5 text-[16px] text-late"><LogOut className="size-5" />退出登录</button>
      </Dialog>
    </div>
  )
}
