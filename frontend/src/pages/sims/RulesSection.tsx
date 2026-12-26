// 保号页底部的规则清单：每家运营商一条，没有这家的卡也能记
import { ChevronRight, Plus } from 'lucide-react'
import type { KeepRule, Subscription } from '@/api/types'
import { CountryTag } from '@/components/CountryTag'
import { Button } from '@/components/ui/Button'
import { shortDate } from '@/lib/format'
import { ruleKey } from './model'

export function RulesSection({ rules, sims, onOpen, onAdd }: {
  rules: KeepRule[]
  sims: Subscription[]
  onOpen: (r: KeepRule) => void
  onAdd: () => void
}) {
  const owned = new Set(sims.map((s) => ruleKey(s.country, s.vendor)))
  return (
    <section id="keep-rules" className="mb-12 scroll-mt-24 border-t-[3px] border-fg pt-4" aria-label="保号规则">
      <div className="mb-4 flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <h2 className="text-[22px] font-bold text-fg">保号规则</h2>
        {rules.length > 0 && <span className="text-[13px] text-muted">{rules.length} 家</span>}
        <div className="flex-1" />
        <Button variant="secondary" size="sm" icon={<Plus className="size-4" />} onClick={onAdd}>写规则</Button>
      </div>
      {rules.length === 0 ? (
        <p className="text-[15px] text-muted">还没有规则。记下各家多久要用一次、哪些操作才算，卡面上会自动显示。</p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface">
          {rules.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => onOpen(r)} className="flex w-full items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-surface-2">
                <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-4">
                  <span className="flex flex-wrap items-center gap-x-2 text-[15px] sm:w-64 sm:shrink-0">
                    <b className="text-fg">{r.vendor}</b>
                    <CountryTag value={r.country} className="text-[13px] text-muted" />
                    {!owned.has(ruleKey(r.country, r.vendor)) && <span className="text-[13px] text-muted">没有这张卡</span>}
                  </span>
                  <span className="mt-0.5 block min-w-0 flex-1 text-[15px] break-words text-soft sm:mt-0">{r.summary}</span>
                </span>
                {r.checked_on && <span className="hidden shrink-0 text-[13px] text-muted md:block">{shortDate(r.checked_on)}查的</span>}
                <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
