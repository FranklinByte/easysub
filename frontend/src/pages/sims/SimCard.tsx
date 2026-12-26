// 一张保号卡：国家 / 运营商 / 号码，截止日和有效期，保号方法、费用、每次延长，余额和宽限期
import { BookOpen, Copy, Ellipsis, History, ListChecks, Pause, Pencil, Play, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import type { KeepRule, Subscription } from '@/api/types'
import { CountryTag } from '@/components/CountryTag'
import { isImageIcon, SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { Menu } from '@/components/ui/misc'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { money, shortDate } from '@/lib/format'
import { extendLabel, keepActionLabel, simAmountBase, simDueText, simStatus, validityLeft } from './model'
import { ActionIcon, SIM_TEXT_TONE, SimBadge, ValidityBar } from './parts'

export interface SimHandlers {
  onKeep: (s: Subscription) => void
  onHistory: (s: Subscription) => void
  onEdit: (s: Subscription) => void
  onToggle: (s: Subscription) => void
  onDelete: (s: Subscription) => void
  /** 看这张卡的规则；还没有就写一条 */
  onRule: (s: Subscription, rule?: KeepRule) => void
}

async function copy(text: string) {
  if (await copyText(text)) toast.success(`已复制 ${text}`)
  else toast.error('复制失败，请手动选择号码复制')
}

export function SimCard({ sim, rule, base, today, highlight, h }: { sim: Subscription; rule?: KeepRule; base: string; today: string; highlight?: boolean; h: SimHandlers }) {
  const navigate = useNavigate()
  const st = simStatus(sim, today)
  const forever = st === 'forever'
  const left = forever ? 1 : validityLeft(sim, today)
  const unknown = sim.keep_action === 'other' && !sim.keep_detail   // 只知道截止日，还没填怎么保号
  const dueText = simDueText(sim, today)
  const urgent = st === 'late' || st === 'lost'
  const showBase = sim.currency !== base && sim.amount > 0 && sim.amount_in_base != null

  const CUT = 'polygon(0 0, calc(100% - 38px) 0, 100% 38px, 100% 100%, 0 100%)'
  return (
    <article id={`sim-${sim.id}`} className={cn('min-w-0 scroll-mt-24 rounded-[14px] p-[1.5px]', highlight ? 'bg-accent' : urgent ? 'bg-late' : st === 'soon' ? 'bg-fg' : 'bg-line-strong')} style={{ clipPath: CUT }}>
      <div className="flex h-full flex-col rounded-[13px] bg-surface" style={{ clipPath: CUT }}>
        <div className="flex-1 px-5 pt-5 pb-4">
          <div className="flex items-start gap-4 pr-9">
            <Chip dim={!sim.is_active} />
            <div className="min-w-0">
              <h3 className={cn('truncate text-[19px] leading-snug font-bold', sim.is_active ? 'text-fg' : 'text-muted')}>{sim.name}</h3>
              <div className="flex min-w-0 items-center gap-1.5 text-[14px] text-muted">
                {isImageIcon(sim.icon) && <SubIcon icon={sim.icon} name={sim.name} size={24} />}
                {sim.country ? <CountryTag value={sim.country} /> : '没填国家'}{sim.vendor && <span className="truncate">{sim.vendor}</span>}
              </div>
            </div>
          </div>
          {sim.phone_number && (
            <button type="button" onClick={() => copy(sim.phone_number!)} title="复制号码" className="group mt-3 inline-flex max-w-full items-center gap-2 text-left">
              <span className="num truncate text-[20px] text-fg">{sim.phone_number}</span><Copy className="size-4 shrink-0 text-faint group-hover:text-fg" />
            </button>
          )}

          <div className="mt-4 flex items-end justify-between gap-3">
            <div>
              <div className="text-[13px] text-muted">截止</div>
              <div className={cn('num text-[28px] leading-none font-semibold', urgent ? 'text-late' : 'text-fg')}>{sim.keep_action === 'none' ? '永久' : sim.next_renewal_date ? shortDate(sim.next_renewal_date) : '未设'}</div>
            </div>
            <SimBadge status={st} />
          </div>
          <div className="mt-2.5"><ValidityBar left={st === 'paused' ? null : left} status={st} label={`有效期：${dueText}`} /></div>
          <div className={cn('mt-1.5 text-[14px]', SIM_TEXT_TONE[st], (urgent || st === 'soon') && 'font-medium')}>{st === 'paused' ? '已停用，不提醒' : dueText}</div>

          <div className="mt-4 border-t border-line pt-3">
            <div className="flex items-start gap-2 text-[15px] text-fg">
              <ActionIcon action={sim.keep_action} className="mt-[4px] size-4 shrink-0" />
              <span className="min-w-0 break-words">{unknown ? <span className="text-muted">还没填怎么保号、每次延长多久</span> : <b>{sim.auto_renew && !forever ? '自动扣费' : keepActionLabel(sim.keep_action)}</b>}{sim.keep_detail && <span className="text-soft">，{sim.keep_detail}</span>}</span>
            </div>
            {!forever && sim.keep_action !== 'none' && !unknown && (
              <p className="mt-1 text-[14px] text-muted">
                {sim.amount > 0 ? <>每次 {money(sim.amount, sim.currency)}{showBase && `（≈ ${money(simAmountBase(sim, base), base)}）`}</> : sim.auto_renew ? '费用没填' : '不花钱'}，{sim.keep_from === 'due' ? '在原截止日上加' : '从保号当天起延长'} {extendLabel(sim.cycle, sim.cycle_count)}
              </p>
            )}
            <p className="mt-1 text-[14px] text-muted">
              {[
                sim.balance != null ? `余额 ${money(sim.balance, sim.currency)}${sim.balance_on ? `（${shortDate(sim.balance_on)}）` : ''}` : '',
                sim.grace_days != null ? `宽限 ${sim.grace_days} 天` : '',
                sim.last_renewed_at ? `上次保号 ${shortDate(sim.last_renewed_at)}` : '',
              ].filter(Boolean).join('，')}
            </p>
            {rule && (
              <button type="button" onClick={() => h.onRule(sim, rule)} className="group mt-2 flex w-full items-start gap-2 text-left text-[14px] text-soft hover:text-fg">
                <BookOpen className="mt-[3px] size-4 shrink-0 text-muted" aria-hidden />
                <span className="min-w-0 break-words">{rule.summary} <span className="whitespace-nowrap text-accent-strong group-hover:underline">看规则</span></span>
              </button>
            )}
            {sim.notes && <p className="mt-1 line-clamp-2 text-[14px] break-words text-muted" title={sim.notes}>{sim.notes}</p>}
          </div>
        </div>

        <div className="flex items-center gap-1.5 px-5 pb-4">
          {sim.keep_action !== 'none' && !sim.auto_renew && <Button variant={urgent || st === 'soon' ? 'primary' : 'secondary'} onClick={() => h.onKeep(sim)} disabled={!sim.is_active} aria-label={`标记 ${sim.name} 已保号`}>标记已保号</Button>}
          <Button variant="ghost" icon={<History className="size-4" />} onClick={() => h.onHistory(sim)}>记录</Button>
          <div className="flex-1" />
          <Button variant="ghost" size="icon" aria-label={`编辑 ${sim.name}`} title="编辑" onClick={() => h.onEdit(sim)}><Pencil className="size-4" /></Button>
          <Menu
            trigger={<Button variant="ghost" size="icon" aria-label={`${sim.name} 更多操作`}><Ellipsis className="size-5" /></Button>}
            items={[
              sim.is_active
                ? { label: '停用（不再提醒）', icon: <Pause />, onSelect: () => h.onToggle(sim) }
                : { label: '重新启用', icon: <Play />, onSelect: () => h.onToggle(sim) },
              ...(sim.phone_number ? [{ label: '复制号码', icon: <Copy />, onSelect: () => { void copy(sim.phone_number!) } }] : []),
              { label: rule ? '看保号规则' : '写保号规则', icon: <BookOpen />, onSelect: () => h.onRule(sim, rule) },
              { label: '在订阅页打开', icon: <ListChecks />, onSelect: () => navigate(`/subscriptions?edit=${sim.id}`) },
              'sep',
              { label: '删除', icon: <Trash2 />, danger: true, onSelect: () => h.onDelete(sim) },
            ]}
          />
        </div>
      </div>
    </article>
  )
}

/** SIM 芯片（柔和拉丝黄铜，适配暗色暖炭黑底） */
function Chip({ dim }: { dim?: boolean }) {
  return (
    <svg viewBox="0 0 44 36" className={cn('mt-0.5 h-9 w-11 shrink-0', dim && 'opacity-40 grayscale')} aria-hidden>
      <rect x="1" y="1" width="42" height="34" rx="6" fill="#d2a84b" stroke="#85651d" strokeWidth="1.5" />
      <path d="M1 12.5h13v11H1M43 12.5H30v11h13M14 1v34M30 1v34M14 18h16" fill="none" stroke="#85651d" strokeWidth="1.5" />
    </svg>
  )
}
