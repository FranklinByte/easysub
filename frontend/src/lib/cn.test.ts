import { describe, expect, it } from 'vitest'
import { cn } from './cn'

describe('cn', () => {
  it('lets later classes override earlier ones, including our theme colors', () => {
    expect(cn('inline-flex', 'hidden sm:inline-flex')).toBe('hidden sm:inline-flex')
    expect(cn('text-muted hover:text-fg', 'text-late')).toBe('hover:text-fg text-late')
    expect(cn('w-full h-9', 'w-40')).toBe('h-9 w-40')
    expect(cn('rounded-lg bg-surface-3/70', 'rounded-2xl')).toBe('bg-surface-3/70 rounded-2xl')
    expect(cn('text-[13px] text-soft', 'text-fg')).toBe('text-[13px] text-fg')
  })
})
