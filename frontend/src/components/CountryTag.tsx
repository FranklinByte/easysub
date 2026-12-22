import { cn } from '@/lib/cn'
import { countryName, isKnownCountry } from '@/lib/countries'

/** 国家/地区标签：两位代码的小方块 + 中文名（不认识的自填文字只显示文字） */
export function CountryTag({ value, className, compact }: { value: string | null | undefined; className?: string; compact?: boolean }) {
  if (!value) return null
  const known = isKnownCountry(value)
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap', className)} title={countryName(value)}>
      {known && (
        <span className="num rounded-[4px] border border-line-strong bg-surface-3 px-1 text-[11px] leading-[16px] font-semibold tracking-wide text-soft">
          {value.toUpperCase()}
        </span>
      )}
      {(!compact || !known) && <span>{countryName(value)}</span>}
    </span>
  )
}
