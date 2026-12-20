import { describe, expect, it } from 'vitest'
import { addCycle, diffDays, initialAnchor } from './billing'

describe('addCycle', () => {
  it('keeps the month-end anchor through short months', () => {
    const a = initialAnchor('month', '2026-01-31')
    expect(addCycle('2026-01-31', 'month', 1, a)).toBe('2026-02-28')
    expect(addCycle('2026-02-28', 'month', 1, a)).toBe('2026-03-31')
  })
  it('handles leap years for yearly plans', () => {
    expect(addCycle('2024-02-29', 'year', 1, 29)).toBe('2025-02-28')
    expect(addCycle('2025-02-28', 'year', 3, 29)).toBe('2028-02-29')
  })
  it('adds days and weeks across month boundaries', () => {
    expect(addCycle('2026-12-28', 'week', 1)).toBe('2027-01-04')
    expect(addCycle('2026-02-27', 'day', 3)).toBe('2026-03-02')
  })
})

describe('diffDays', () => {
  it('counts calendar days', () => {
    expect(diffDays('2026-12-20', '2026-12-27')).toBe(7)
    expect(diffDays('2026-12-20', '2026-12-18')).toBe(-2)
  })
})
