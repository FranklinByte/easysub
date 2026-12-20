import * as RSwitch from '@radix-ui/react-switch'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function Switch({ checked, onChange, disabled, id, className }: {
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
  id?: string
  className?: string
}) {
  return (
    <RSwitch.Root
      id={id}
      checked={checked}
      onCheckedChange={onChange}
      disabled={disabled}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-line-strong bg-surface-3 transition-colors',
        'data-[state=checked]:border-accent data-[state=checked]:bg-accent disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
    >
      <RSwitch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-fg shadow transition-transform data-[state=checked]:translate-x-[17px] data-[state=checked]:bg-on-accent" />
    </RSwitch.Root>
  )
}

/** 一行：左边标题+说明，右边开关 */
export function SwitchRow({ label, desc, checked, onChange, disabled }: {
  label: ReactNode
  desc?: ReactNode
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-2">
      <span className="min-w-0">
        <span className="block text-sm text-fg">{label}</span>
        {desc && <span className="mt-0.5 block text-[12px] text-muted">{desc}</span>}
      </span>
      <Switch checked={checked} onChange={onChange} disabled={disabled} />
    </label>
  )
}
