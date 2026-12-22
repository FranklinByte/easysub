// 座位图：一辆车有几个位、谁坐着、谁还没交、哪里空着。车队页用大的，今天页用小的。
import type { ShareMember } from '@/api/types'
import { cn } from '@/lib/cn'
import { daysText, money } from '@/lib/format'
import { memberStatus, type MemberStatus } from './model'

/** 座位颜色：正常 = 站牌蓝，7 天内 = 黄，逾期 = 红，空位 = 虚线 */
const FILL: Record<MemberStatus, string> = {
  ok: 'bg-accent text-on-accent', none: 'bg-accent text-on-accent', soon: 'bg-now text-on-now', late: 'bg-late text-bg', off: 'bg-surface-3 text-faint',
  vacant: 'border-2 border-dashed border-line-strong bg-transparent text-faint',
}

function Seat({ m, size, status }: { m: ShareMember; size: number; status: MemberStatus }) {
  const vacant = status === 'vacant'
  return (
    <span aria-hidden className="flex flex-col items-center" style={{ width: size }}>
      <span className={cn('rounded-t-[5px]', vacant ? 'border-2 border-b-0 border-dashed border-line-strong' : FILL[status])} style={{ width: size * 0.5, height: size * 0.2, marginBottom: vacant ? 0 : 2 }} />
      <span className={cn('num grid w-full place-items-center rounded-[7px] font-semibold', FILL[status])} style={{ height: size * 0.92, fontSize: size * 0.42 }}>
        {vacant ? '空' : m.name.trim().charAt(0).toUpperCase()}
      </span>
    </span>
  )
}

export function Seats({ members, onSeat, mini }: { members: ShareMember[]; onSeat?: (m: ShareMember, status: MemberStatus) => void; mini?: boolean }) {
  const list = members.filter((m) => m.is_active)
  if (mini) {
    return <span className="flex flex-wrap gap-1.5">{list.map((m) => <Seat key={m.id} m={m} size={24} status={memberStatus(m)} />)}</span>
  }
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-x-2 gap-y-5">
      {list.map((m) => {
        const st = memberStatus(m)
        const vacant = st === 'vacant'
        const due = vacant ? '等人上车' : m.next_due_date ? daysText(m.next_due_date) : '未设日期'
        return (
          <li key={m.id} className="min-w-0">
            <button type="button" onClick={() => onSeat?.(m, st)} aria-label={vacant ? `空位，${money(m.amount, m.currency)}，点击填上车友` : `${m.name}，${money(m.amount, m.currency)}，${due}，点击记收款`}
              className="flex w-full flex-col items-center rounded-[var(--radius-card)] px-1 py-2 text-center transition-colors hover:bg-surface-2">
              <Seat m={m} size={52} status={st} />
              <span className={cn('mt-2 w-full truncate text-[14px]', vacant ? 'text-muted' : 'font-medium text-fg')}>{m.name}</span>
              <span className="num text-[15px] text-fg">{money(m.amount, m.currency)}</span>
              <span className={cn('text-[13px]', st === 'late' ? 'font-medium text-late' : st === 'soon' ? 'font-medium text-soon' : 'text-muted')}>{due}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
