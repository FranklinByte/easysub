// 提醒规则：免打扰时段、每周汇总（存在用户的 notify_settings 里，PATCH /api/me），
// 以及只读的每日检查时间和「会提醒什么」说明（这些由后端固定，界面上不能改）。
import { CalendarDays, Check, Clock3, ListChecks, Moon } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import type { User } from '@/api/types'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { Input, NativeSelect } from '@/components/ui/Field'
import { Skeleton } from '@/components/ui/misc'
import { Switch } from '@/components/ui/Switch'
import { cn } from '@/lib/cn'
import { sameValue, type NotifyRules, type SystemInfo } from './types'

// 后端 digest_weekday：0 = 周一 … 6 = 周日（Python date.weekday()）
const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

function readRules(ns: Record<string, unknown> | null | undefined): NotifyRules {
  const s = ns || {}
  const wd = Number(s.digest_weekday ?? 0)
  return {
    quiet_start: typeof s.quiet_start === 'string' ? s.quiet_start : '',
    quiet_end: typeof s.quiet_end === 'string' ? s.quiet_end : '',
    digest_enabled: !!s.digest_enabled,
    digest_weekday: Number.isInteger(wd) && wd >= 0 && wd <= 6 ? wd : 0,
  }
}

export function RulesCard({ user, info, infoLoading }: { user: User; info?: SystemInfo; infoLoading: boolean }) {
  const { updateMe } = useAuth()
  const id = useId()
  const [base, setBase] = useState(() => readRules(user.notify_settings))
  const [rules, setRules] = useState(base)
  const [saving, setSaving] = useState(false)
  const dirty = !sameValue(rules, base)
  const set = (patch: Partial<NotifyRules>) => setRules((r) => ({ ...r, ...patch }))

  const quietOn = !!(rules.quiet_start || rules.quiet_end)
  const quietHalf = quietOn && !(rules.quiet_start && rules.quiet_end)
  const overnight = !!(rules.quiet_start && rules.quiet_end && rules.quiet_start > rules.quiet_end)
  const tz = info?.timezone

  const save = async () => {
    setSaving(true)
    try {
      // 保留 notify_settings 里的其它字段，只改本页负责的四项（空时间存 null，和旧界面一致）
      await updateMe({
        notify_settings: {
          ...(user.notify_settings || {}),
          quiet_start: rules.quiet_start || null,
          quiet_end: rules.quiet_end || null,
          digest_enabled: rules.digest_enabled,
          digest_weekday: rules.digest_weekday,
        },
      })
      setBase(rules)
      toast.success('提醒规则已保存')
    } catch (e) {
      toast.error((e as Error).message || '保存失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="flex flex-col">
      <CardHeader title="提醒规则" desc="对所有渠道生效" />

      <div className="flex flex-col divide-y divide-line border-t border-line">
        {/* 免打扰 */}
        <Section icon={<Moon />} title="免打扰时段" htmlFor={`${id}-quiet`} action={
          <Switch
            id={`${id}-quiet`}
            checked={quietOn}
            onChange={(v) => set(v ? { quiet_start: rules.quiet_start || '22:00', quiet_end: rules.quiet_end || '08:00' } : { quiet_start: '', quiet_end: '' })}
          />
        }>
          {quietOn ? (
            <>
              <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                <Input id={`${id}-qs`} type="time" aria-label="免打扰开始" value={rules.quiet_start} className="num" onChange={(e) => set({ quiet_start: e.target.value })} />
                <span className="text-[14px] text-faint">至</span>
                <Input id={`${id}-qe`} type="time" aria-label="免打扰结束" value={rules.quiet_end} className="num" onChange={(e) => set({ quiet_end: e.target.value })} />
              </div>
              {quietHalf ? (
                <p className="mt-2 text-[13px] text-soon">开始和结束时间都要填，免打扰才会生效。</p>
              ) : (
                <p className="mt-2 text-[13px] text-muted">
                  {rules.quiet_start === rules.quiet_end ? '开始和结束时间相同，相当于不免打扰。' : `${rules.quiet_start} 至${overnight ? '次日 ' : ' '}${rules.quiet_end}`}
                  {tz ? ` · 按服务器时区（${tz}）` : ''}
                </p>
              )}
            </>
          ) : null}
          <p className="mt-2 text-[13px] text-faint">免打扰期间只暂缓非紧急提醒；今天或明天到期的照常发，其余等免打扰结束后补发。</p>
        </Section>

        {/* 每周汇总 */}
        <Section icon={<CalendarDays />} title="每周汇总" htmlFor={`${id}-digest`} action={<Switch id={`${id}-digest`} checked={rules.digest_enabled} onChange={(v) => set({ digest_enabled: v })} />}>
          {rules.digest_enabled && (
            <div className="mt-3 flex items-center gap-2">
              <label htmlFor={`${id}-wd`} className="shrink-0 text-[14px] text-soft">每周</label>
              <NativeSelect id={`${id}-wd`} value={rules.digest_weekday} className="w-28" onChange={(e) => set({ digest_weekday: Number(e.target.value) })}>
                {WEEKDAYS.map((d, i) => <option key={i} value={i}>{d}</option>)}
              </NativeSelect>
              <span className="text-[14px] text-soft">08:00 推送</span>
            </div>
          )}
          <p className="mt-2 text-[13px] text-faint">汇总已过期和未来 30 天要续费的项目，没有内容时不发。</p>
        </Section>

        {/* 每日检查 */}
        <Section icon={<Clock3 />} title="每日检查时间" action={
          infoLoading ? <Skeleton className="h-5 w-12" /> : <span className="num text-[15px] font-semibold text-fg">{info?.reminder_scan_time || '—'}</span>
        }>
          <p className="mt-1 text-[13px] text-faint">
            每天这个时间检查一次并发送当天的提醒{tz ? `（${tz}）` : ''}。由服务器环境变量 REMINDER_SCAN_TIME 设置，改后重启生效。
          </p>
        </Section>

        {/* 会提醒什么 */}
        <Section icon={<ListChecks />} title="会提醒什么">
          <ul className="mt-2 flex flex-col gap-1.5 text-[13px]">
            <EventRow name="付款" desc="提前几天由每个订阅自己定，到期当天必发；手动续费的过期后第 1、3、7 天、之后每周" />
            <EventRow name="收车费" desc="默认提前 3 天、1 天和当天，逾期后同上" />
            <EventRow name="保号" desc="默认提前 14、7、3、1 天和当天，过期后提醒到宽限期结束" />
            <EventRow name="自动扣款顺延" desc="到期第二天告诉你扣了哪笔、下次几号" />
            <EventRow name="试用结束" desc="提前 3 天、1 天和当天" />
            <EventRow name="取消截止" desc="提前 3 天、1 天和当天" />
            <EventRow name="付款卡到期" desc="45 天内到期，每月提一次" />
            <EventRow name="每周汇总" desc={rules.digest_enabled ? `每${WEEKDAYS[rules.digest_weekday]}` : '未开启'} muted={!rules.digest_enabled} />
          </ul>
          <p className="mt-2.5 text-[13px] text-faint">每个渠道一天只发一条，把当天的事合在一起。没发出去会自动重试，服务器当时没在运行也会补发。Telegram 消息下面带按钮，点了直接标记，点错能撤销。</p>
        </Section>
      </div>

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-line px-5 py-3">
        <div className="min-w-0 text-[13px]">
          {dirty ? (
            <span className="flex items-center gap-2 text-soon">
              <span className="size-1.5 rounded-full bg-soon" />未保存
              <button type="button" onClick={() => setRules(base)} className="text-muted underline-offset-2 hover:text-fg hover:underline">撤销</button>
            </span>
          ) : <span className="text-faint">已保存</span>}
        </div>
        <Button variant="primary" size="sm" icon={<Check className="size-3.5" />} loading={saving} disabled={!dirty} onClick={save}>保存规则</Button>
      </div>
    </Card>
  )
}

function Section({ icon, title, htmlFor, action, children }: { icon: ReactNode; title: ReactNode; htmlFor?: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <div className="px-5 py-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-3 text-soft [&>svg]:size-3.5">{icon}</span>
          {htmlFor
            ? <label htmlFor={htmlFor} className="cursor-pointer truncate text-[14px] font-medium text-fg">{title}</label>
            : <span className="truncate text-[14px] font-medium text-fg">{title}</span>}
        </div>
        {action && <div className="flex shrink-0 items-center">{action}</div>}
      </div>
      {children}
    </div>
  )
}

function EventRow({ name, desc, muted }: { name: string; desc: string; muted?: boolean }) {
  return (
    <li className={cn('border-t border-line pt-2 first:border-0 first:pt-0', muted && 'text-faint')}>
      <span className="font-medium text-fg">{name}</span><span className="block text-muted">{desc}</span>
    </li>
  )
}
