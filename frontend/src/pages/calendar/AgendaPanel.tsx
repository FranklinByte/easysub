import { CalendarDays, CalendarX2, HandCoins, Hourglass, RefreshCw, Smartphone, X } from 'lucide-react'
import { Link } from 'react-router'
import type { Category, ShareMember, Subscription } from '@/api/types'
import { SubIcon } from '@/components/SubIcon'
import { Button } from '@/components/ui/Button'
import { SectionBlock } from '@/components/ui/Card'
import { Badge, EmptyState, Tip } from '@/components/ui/misc'
import { daysFromToday } from '@/lib/billing'
import { cn } from '@/lib/cn'
import { SOON_DAYS, cycleLabel, daysText, displayName, money, relDay, shortDate, weekdayName } from '@/lib/format'
import { memberStatus } from '@/pages/carpool/model'
import { MemberContact, MemberName } from '@/pages/carpool/MemberLinks'
import { MemberAvatar } from '@/pages/carpool/parts'
import { keepActionLabel } from '@/pages/sims/model'
import { CollectMark, KeepMark, dotTone } from './MonthGrid'
import { TONE_LABEL, isBilling, isKeepOcc, occTone, type OccTone, type Occurrence, type YM } from './occurrences'

export { relDay }

function groupByDate(items: Occurrence[]): [string, Occurrence[]][] {
  const m = new Map<string, Occurrence[]>()
  for (const o of items) {
    if (!m.has(o.date)) m.set(o.date, [])
    m.get(o.date)!.push(o)
  }
  return [...m.entries()]
}

function OccBadge({ o, today }: { o: Occurrence; today: string }) {
  const tone = occTone(o, today)
  if (o.kind === 'past') return <Tip content="按周期从下次续费日往前推算，实际扣费以账单为准"><span><Badge tone="muted">往期</Badge></span></Tip>
  if (o.kind === 'projected') return <Tip content="按周期推算的后续续费日，续费后会自动顺延"><span><Badge tone="muted">预估</Badge></span></Tip>
  if (o.kind === 'trial' || o.kind === 'cancel') return <Badge tone="info" dot>{o.kind === 'trial' ? '试用结束' : '取消截止'}</Badge>
  return <Badge tone={tone === 'late' ? 'late' : tone === 'soon' ? 'soon' : tone === 'keep' ? 'accent' : 'ok'} dot>{daysText(o.date)}</Badge>
}

function OccRow({ o, today, cat, base, onRenew, onKeep }: {
  o: Occurrence
  today: string
  cat?: Category
  base: string
  onRenew: (s: Subscription) => void
  onKeep: (s: Subscription) => void
}) {
  const s = o.sub
  const deadline = o.kind === 'trial' || o.kind === 'cancel'
  const keep = isKeepOcc(o)
  const late = o.kind === 'due' && occTone(o, today) === 'late'
  const href = keep ? `/sims?sim=${s.id}` : `/subscriptions?edit=${s.id}`

  return (
    <div className={cn('group flex items-center gap-3 rounded-[var(--radius-card)] px-2.5 py-2.5 transition-colors hover:bg-surface-2', o.kind === 'past' && 'opacity-70')}>
      <div className="relative shrink-0">
        <SubIcon icon={s.icon} name={s.name} size={34} />
        {deadline && (
          <span className="absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full border-2 border-surface bg-info text-bg [&>svg]:size-2.5">
            {o.kind === 'trial' ? <Hourglass /> : <CalendarX2 />}
          </span>
        )}
        {keep && !deadline && (
          <KeepMark size={18} round className="absolute -right-1.5 -bottom-1 border-2 border-bg" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <Link to={href} className="truncate text-sm font-medium text-fg underline-offset-2 hover:underline">{s.name}</Link>
          {keep && <span className="shrink-0 text-[12px] text-accent-strong">保号</span>}
          {!keep && s.plan && <span className="hidden truncate text-[13px] text-muted sm:inline">· {s.plan}</span>}
        </div>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px] text-muted">
          {keep ? (
            <span className="truncate">
              {s.auto_renew ? '自动扣费' : keepActionLabel(s.keep_action)}
              {s.keep_detail ? ` · ${s.keep_detail}` : ''}
            </span>
          ) : (
            <>
              <span className={deadline ? 'truncate' : 'shrink-0'}>{deadline ? (o.kind === 'trial' ? '试用到期，记得决定是否继续' : '在这天前取消可避免扣费') : cycleLabel(s.cycle, s.cycle_count)}</span>
              {!deadline && cat && <span className="truncate">· {cat.icon} {displayName(cat.name)}</span>}
              {!deadline && !s.auto_renew && <span className="hidden shrink-0 sm:inline">· 手动续费</span>}
            </>
          )}
        </div>
        {s.remark && <div className="mt-0.5 truncate text-[13px] text-faint">{s.remark}</div>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {!deadline && (s.amount > 0 || !keep) && (
          <div className="num text-right text-sm font-medium text-fg">
            {money(s.amount, s.currency)}
            {s.currency !== base && o.amount > 0 && <span className="ml-1 hidden text-[12px] font-normal text-faint sm:inline xl:hidden">≈{money(o.amount, base)}</span>}
          </div>
        )}
        <OccBadge o={o} today={today} />
      </div>
      {o.kind === 'due' && !(keep && s.auto_renew) ? (
        <Tip content={keep ? '标记已保号' : '标记已付'}>
          <Button
            variant={late ? 'danger' : 'ghost'}
            size="icon-sm"
            aria-label={keep ? `保号 ${s.name}` : `续费 ${s.name}`}
            onClick={() => (keep ? onKeep(s) : onRenew(s))}
            className={cn(!late && 'sm:opacity-60 sm:group-hover:opacity-100 sm:focus-visible:opacity-100')}
          >
            {keep ? <Smartphone className="size-3.5" /> : <RefreshCw className="size-3.5" />}
          </Button>
        </Tip>
      ) : <span className="w-7 shrink-0" aria-hidden />}
    </div>
  )
}

/** 收车费：车友 + 母号，带「标记已收」 */
function CollectRow({ o, today, base, onPay }: { o: Occurrence; today: string; base: string; onPay: (m: ShareMember, s: Subscription) => void }) {
  const m = o.member!
  const s = o.sub
  const st = memberStatus(m, today)
  const late = st === 'late'
  return (
    <div className="group flex items-center gap-3 rounded-[var(--radius-card)] px-2.5 py-2.5 transition-colors hover:bg-surface-2">
      <div className="relative shrink-0">
        <MemberAvatar name={m.name} size={34} />
        <CollectMark size={18} round className="absolute -right-1.5 -bottom-1 border-2 border-bg" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <MemberName m={m} className="truncate text-sm font-medium text-fg" />
          <span className="shrink-0 text-[12px] text-ok">{s.billing_type === 'collect' ? '收款' : '收车费'}</span>
        </div>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px] text-muted">
          <SubIcon icon={s.icon} name={s.name} size={14} />
          <Link to={`/carpool?sub=${s.id}`} className="truncate hover:underline">{s.name}</Link>
          <span className="hidden shrink-0 sm:inline">· {cycleLabel(m.cycle, m.cycle_count)}</span>
        </div>
        <MemberContact contact={m.contact} className="mt-0.5 text-[13px] break-words text-faint" />
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <div className="num text-right text-sm font-medium text-ok">
          +{money(m.amount, m.currency)}
          {m.currency !== base && o.amount > 0 && <span className="ml-1 hidden text-[12px] font-normal text-faint sm:inline xl:hidden">≈{money(o.amount, base)}</span>}
        </div>
        <Badge tone={late ? 'late' : st === 'soon' ? 'soon' : 'ok'} dot>{daysText(m.next_due_date)}</Badge>
      </div>
      <Tip content="标记已收">
        <Button
          variant={late ? 'danger' : 'ghost'}
          size="icon-sm"
          aria-label={`${m.name} 标记已收`}
          onClick={() => onPay(m, s)}
          className={cn(!late && 'sm:opacity-60 sm:group-hover:opacity-100 sm:focus-visible:opacity-100')}
        >
          <HandCoins className="size-3.5" />
        </Button>
      </Tip>
    </div>
  )
}

function Group({ date, today, children }: { date: string; today: string; children: React.ReactNode }) {
  const d = daysFromToday(date) ?? 0
  const isToday = date === today
  return (
    <div className="mt-2 first:mt-0">
      <div className="flex items-center gap-2 px-2.5 py-1.5 text-[13px]">
        <span className={cn('size-1.5 rounded-full', isToday ? 'bg-now' : d < 0 ? 'bg-faint' : d <= SOON_DAYS ? 'bg-soon' : 'bg-line-strong')} />
        <span className={cn('num font-medium', d < 0 ? 'text-muted' : 'text-soft')}>{shortDate(date)} {weekdayName(date)}</span>
        <span className={cn(isToday ? 'text-accent-strong' : d >= 0 && d <= SOON_DAYS ? 'text-soon' : 'text-faint')}>· {relDay(date)}</span>
      </div>
      <div>{children}</div>
    </div>
  )
}

/** 选中某天时列出当天事项；没选中时列出整月日程 */
export function AgendaPanel({ ym, selected, items, today, base, catMap, onClear, onRenew, onKeep, onPay }: {
  ym: YM
  selected: string | null
  items: Occurrence[]
  today: string
  base: string
  catMap: Map<number, Category>
  onClear: () => void
  onRenew: (s: Subscription) => void
  onKeep: (s: Subscription) => void
  onPay: (m: ShareMember, s: Subscription) => void
}) {
  const billing = items.filter(isBilling)
  const keeps = billing.filter(isKeepOcc)
  const sum = billing.reduce((n, o) => n + o.amount, 0)
  const collect = items.filter((o) => o.kind === 'collect')
  const deadlines = items.length - billing.length - collect.length
  const title = selected ? `${shortDate(selected)} ${weekdayName(selected)}` : `${ym.month}月日程`
  const parts = [
    billing.length ? `${billing.length} 笔到期${sum > 0 ? `，合计 ${money(sum, base)}` : ''}` : '',
    keeps.length ? `含 ${keeps.length} 张保号` : '',
    collect.length ? `${collect.length} 笔待收` : '',
    deadlines ? `${deadlines} 个截止日` : '',
  ].filter(Boolean)
  const desc = parts.length ? parts.join(' · ') : undefined

  const row = (o: Occurrence) => o.kind === 'collect' && o.member ? (
    <CollectRow key={o.id} o={o} today={today} base={base} onPay={onPay} />
  ) : (
    <OccRow key={o.id} o={o} today={today} cat={o.sub.category_id != null ? catMap.get(o.sub.category_id) : undefined} base={base} onRenew={onRenew} onKeep={onKeep} />
  )

  return (
    <SectionBlock
      title={<span className="flex items-center gap-2">{title}{selected && <Badge tone={selected === today ? 'accent' : 'muted'}>{relDay(selected)}</Badge>}</span>}
      desc={desc}
      action={selected ? <Button variant="ghost" size="sm" icon={<X className="size-3.5" />} onClick={onClear}>整月</Button> : undefined}
    >
      <div className="pb-2">
        {items.length === 0 ? (
          <EmptyState
            className="py-10"
            icon={<CalendarDays />}
            title={selected ? '这天没有安排' : '这个月没有安排'}
            desc={selected ? '点日历上带标记的日期查看当天明细' : '可以翻到其它月份看看'}
          />
        ) : selected ? (
          items.map(row)
        ) : (
          groupByDate(items).map(([date, list]) => (
            <Group key={date} date={date} today={today}>{list.map(row)}</Group>
          ))
        )}
      </div>
      {items.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-[13px] text-muted">
          {(['late', 'soon', 'ok', 'keep', 'projected', 'past', 'deadline', 'collect'] as OccTone[])
            .map((t) => [t, items.filter((o) => occTone(o, today) === t).length] as const)
            .filter(([, n]) => n > 0)
            .map(([t, n]) => (
              <span key={t} className="flex items-center gap-1.5">
                <span className={cn('size-[7px] rounded-full', dotTone[t])} />
                {TONE_LABEL[t]}
                <span className="num text-faint">{n}</span>
              </span>
            ))}
        </div>
      )}
    </SectionBlock>
  )
}
