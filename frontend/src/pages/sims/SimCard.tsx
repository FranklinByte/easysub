// 一张保号卡：国家 / 运营商 / 号码，截止日和有效期，保号方法、费用、每次延长，余额和宽限期
import { Copy, Ellipsis, History, ListChecks, Pause, Pencil, Play, ShieldCheck, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import type { Subscription } from '@/api/types'
import { CountryTag } from '@/components/CountryTag'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Menu } from '@/components/ui/misc'
import { cn } from '@/lib/cn'
import { money, shortDate, weekdayName } from '@/lib/format'
import { extendLabel, keepActionLabel, KEEP_FROM_LABEL, simAmountBase, simDueText, simStatus, validityLeft } from './model'
import { ActionIcon, SIM_TEXT_TONE, SimBadge, ValidityBar } from './parts'

export interface SimHandlers {
  onKeep: (s: Subscription) => void
  onHistory: (s: Subscription) => void
  onEdit: (s: Subscription) => void
  onToggle: (s: Subscription) => void
  onDelete: (s: Subscription) => void
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`已复制 ${text}`)
  } catch {
    toast.error('复制失败，请手动选择号码复制')
  }
}

export function SimCard({ sim, base, today, highlight, h }: { sim: Subscription; base: string; today: string; highlight?: boolean; h: SimHandlers }) {
  const navigate = useNavigate()
  const st = simStatus(sim, today)
  const left = validityLeft(sim, today)
  const dueText = simDueText(sim, today)
  const urgent = st === 'late' || st === 'lost'
  const showBase = sim.currency !== base && sim.amount > 0 && sim.amount_in_base != null
  const where = [sim.vendor].filter(Boolean).join(' · ')

  return (
    <Card
      id={`sim-${sim.id}`}
      className={cn(
        'flex scroll-mt-20 flex-col overflow-hidden transition-[box-shadow,border-color] duration-500 lg:scroll-mt-6',
        urgent && 'border-late/40 bg-[linear-gradient(180deg,var(--color-late-soft),transparent_45%)]',
        st === 'soon' && 'border-soon/30',
        highlight && 'border-accent ring-2 ring-accent/40',
      )}
    >
      <div className="flex-1 px-4 pt-4 pb-3">
        {/* 国家 / 运营商 / 状态 */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-muted">
            {sim.country ? <CountryTag value={sim.country} /> : <span className="text-faint">未填国家</span>}
            {where && <><span className="text-faint">·</span><span className="truncate">{where}</span></>}
          </div>
          <SimBadge status={st} />
        </div>

        <h3 className={cn('mt-1.5 truncate text-[16px] font-semibold tracking-tight', sim.is_active ? 'text-fg' : 'text-muted')}>{sim.name}</h3>
        {sim.phone_number ? (
          <button
            type="button"
            onClick={() => copy(sim.phone_number!)}
            className="group mt-0.5 inline-flex max-w-full items-center gap-1.5 rounded-md text-left text-[13px] text-soft hover:text-fg"
            title="复制号码"
          >
            <span className="num truncate">{sim.phone_number}</span>
            <Copy className="size-3.5 shrink-0 text-faint group-hover:text-soft" />
          </button>
        ) : (
          <div className="mt-0.5 text-[12.5px] text-faint">没填号码</div>
        )}

        {/* 截止日 */}
        <div className="mt-3.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[12px] text-faint">截止日</span>
            <span className="num text-[13.5px] font-medium text-fg">
              {sim.next_renewal_date ? <>{shortDate(sim.next_renewal_date)} <span className="font-normal text-muted">{weekdayName(sim.next_renewal_date)}</span></> : '未设'}
            </span>
          </div>
          <div className="mt-1.5">
            <ValidityBar left={st === 'paused' ? null : left} status={st} label={`有效期：${dueText}`} />
          </div>
          <div className={cn('mt-1.5 text-[12.5px]', SIM_TEXT_TONE[st], urgent && 'font-medium')}>{st === 'paused' ? '已停用，不提醒' : dueText}</div>
        </div>

        {/* 怎么保号 */}
        <div className="mt-3.5 rounded-xl border border-line bg-surface-2/60 px-3 py-2.5">
          <div className="flex items-start gap-2 text-[13px] text-fg">
            <ActionIcon action={sim.keep_action} className="mt-[3px] size-3.5 shrink-0 text-accent-strong" />
            <span className="min-w-0 break-words">
              <span className="font-medium">{keepActionLabel(sim.keep_action)}</span>
              {sim.keep_detail && <span className="text-soft">：{sim.keep_detail}</span>}
            </span>
          </div>
          <div className="num mt-1 text-[12px] text-muted">
            {sim.amount > 0 ? <>每次 {money(sim.amount, sim.currency)}{showBase && <span className="text-faint">（≈ {money(simAmountBase(sim, base), base)}）</span>}</> : '不花钱'}
            {' · '}延长 {extendLabel(sim.cycle, sim.cycle_count)}
            <span className="text-faint">（{KEEP_FROM_LABEL[sim.keep_from || 'today']}）</span>
          </div>
        </div>

        {/* 余额 / 宽限期 / 上次保号 */}
        <dl className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
          <div className="min-w-0">
            <dt className="text-faint">余额</dt>
            <dd className="num mt-0.5 truncate text-soft" title={sim.balance_on ? `${shortDate(sim.balance_on)}更新` : undefined}>
              {sim.balance != null ? money(sim.balance, sim.currency) : '—'}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-faint">宽限期</dt>
            <dd className="num mt-0.5 truncate text-soft">{sim.grace_days != null ? `${sim.grace_days} 天` : '—'}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-faint">上次保号</dt>
            <dd className="num mt-0.5 truncate text-soft">{sim.last_renewed_at ? shortDate(sim.last_renewed_at) : '—'}</dd>
          </div>
        </dl>
        {sim.notes && <p className="mt-2.5 line-clamp-2 text-[12px] break-words text-muted" title={sim.notes}>{sim.notes}</p>}
      </div>

      <div className="flex items-center gap-1.5 border-t border-line px-3 py-2.5">
        <Button
          variant={urgent || st === 'soon' ? 'primary' : 'secondary'}
          size="sm"
          icon={<ShieldCheck className="size-3.5" />}
          onClick={() => h.onKeep(sim)}
          disabled={!sim.is_active}
          aria-label={`${sim.name} 已保号`}
        >
          已保号
        </Button>
        <Button variant="ghost" size="sm" icon={<History className="size-3.5" />} onClick={() => h.onHistory(sim)}>记录</Button>
        <div className="flex-1" />
        <Button variant="ghost" size="icon-sm" aria-label={`编辑 ${sim.name}`} title="编辑" onClick={() => h.onEdit(sim)}><Pencil className="size-3.5" /></Button>
        <Menu
          trigger={<Button variant="ghost" size="icon-sm" aria-label={`${sim.name} 更多操作`}><Ellipsis className="size-4" /></Button>}
          items={[
            sim.is_active
              ? { label: '停用（不再提醒）', icon: <Pause />, onSelect: () => h.onToggle(sim) }
              : { label: '重新启用', icon: <Play />, onSelect: () => h.onToggle(sim) },
            ...(sim.phone_number ? [{ label: '复制号码', icon: <Copy />, onSelect: () => { void copy(sim.phone_number!) } }] : []),
            { label: '在订阅页打开', icon: <ListChecks />, onSelect: () => navigate(`/subscriptions?edit=${sim.id}`) },
            'sep',
            { label: '删除', icon: <Trash2 />, danger: true, onSelect: () => h.onDelete(sim) },
          ]}
        />
      </div>
    </Card>
  )
}
