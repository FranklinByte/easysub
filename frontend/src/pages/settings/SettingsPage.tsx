import { Coins, CreditCard, DatabaseBackup, Info, ShieldCheck, SlidersHorizontal, Tags } from 'lucide-react'
import { useEffect, useRef, type ComponentType, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { useAuth } from '@/auth/AuthContext'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { AboutSection } from './AboutSection'
import { AccountSection } from './AccountSection'
import { BackupSection } from './BackupSection'
import { CategoriesSection } from './CategoriesSection'
import { CurrenciesSection } from './CurrenciesSection'
import { PaymentMethodsSection } from './PaymentMethodsSection'
import { PreferencesSection } from './PreferencesSection'

interface Section {
  key: string
  label: string
  desc: string
  icon: ReactNode
  Component: ComponentType
}

const SECTIONS: Section[] = [
  { key: 'account', label: '账号与安全', desc: '个人资料、登录密码、两步验证和 API 令牌', icon: <ShieldCheck />, Component: AccountSection },
  { key: 'preferences', label: '偏好', desc: '基准货币和月度预算', icon: <SlidersHorizontal />, Component: PreferencesSection },
  { key: 'categories', label: '分类', desc: '订阅分组用的分类，可以自定义图标、颜色和顺序', icon: <Tags />, Component: CategoriesSection },
  { key: 'payments', label: '付款方式', desc: '记录每个订阅从哪张卡、哪个账户扣款', icon: <CreditCard />, Component: PaymentMethodsSection },
  { key: 'currencies', label: '货币与汇率', desc: '外币按汇率折算成基准货币，也可以添加自定义货币', icon: <Coins />, Component: CurrenciesSection },
  { key: 'backup', label: '数据备份', desc: '导出、导入你的数据；管理员可以整站备份', icon: <DatabaseBackup />, Component: BackupSection },
  { key: 'about', label: '关于', desc: '版本、系统信息和项目来源', icon: <Info />, Component: AboutSection },
]

export default function SettingsPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  const active = SECTIONS.find((s) => s.key === raw) || SECTIONS[0]
  const chipsRef = useRef<HTMLDivElement>(null)

  const go = (key: string) => {
    setParams((p) => {
      const next = new URLSearchParams(p)
      next.set('tab', key)
      return next
    }, { replace: true })
  }

  // 手机上切换分区后，把选中的标签滚到可见位置
  useEffect(() => {
    const el = chipsRef.current?.querySelector<HTMLElement>(`[data-key="${active.key}"]`)
    el?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }, [active.key])

  const Body = active.Component

  return (
    <div>
      <PageHeader title="设置" desc={user ? `${user.username} · ${user.is_admin ? '管理员' : '成员'}` : undefined} />

      {/* 手机 / 平板：横向滚动的分区标签 */}
      <div
        ref={chipsRef}
        role="tablist"
        aria-label="设置分区"
        className="-mx-4 mb-5 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:hidden [&::-webkit-scrollbar]:hidden"
      >
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            data-key={s.key}
            role="tab"
            aria-selected={s.key === active.key}
            onClick={() => go(s.key)}
            className={cn(
              'flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] whitespace-nowrap transition-colors [&>svg]:size-4',
              s.key === active.key
                ? 'border-accent/40 bg-accent-soft text-accent-strong'
                : 'border-line bg-surface text-muted hover:text-fg',
            )}
          >
            {s.icon}
            {s.label}
          </button>
        ))}
      </div>

      <div className="lg:grid lg:grid-cols-[224px_minmax(0,1fr)] lg:items-start lg:gap-8">
        {/* 桌面：左侧分区导航 */}
        <nav aria-label="设置分区" className="sticky top-8 hidden lg:block">
          <Card className="p-2">
            {SECTIONS.map((s) => {
              const on = s.key === active.key
              return (
                <button
                  key={s.key}
                  onClick={() => go(s.key)}
                  aria-current={on ? 'page' : undefined}
                  className={cn(
                    'relative flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-left text-[13.5px] transition-colors [&>svg]:size-[18px] [&>svg]:shrink-0',
                    on ? 'bg-accent-soft text-accent-strong' : 'text-muted hover:bg-surface-3 hover:text-fg',
                  )}
                >
                  {on && <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-accent" />}
                  {s.icon}
                  <span className="truncate">{s.label}</span>
                </button>
              )
            })}
          </Card>
          <p className="mt-3 px-3 text-[12px] leading-relaxed text-faint">设置保存在服务器上，换设备登录同一账号也一样。</p>
        </nav>

        <section key={active.key} className="min-w-0 animate-fade-in" aria-labelledby="settings-section-title">
          <div className="mb-4">
            <h2 id="settings-section-title" className="flex items-center gap-2 text-[17px] font-semibold text-fg">{active.label}</h2>
            <p className="mt-0.5 text-[13px] text-muted">{active.desc}</p>
          </div>
          <Body />
        </section>
      </div>
    </div>
  )
}
