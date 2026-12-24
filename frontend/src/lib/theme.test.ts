import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  vi.resetModules()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {} }))   // 系统是浅色
  vi.stubGlobal('document', { documentElement: { dataset: {} as Record<string, string> }, querySelector: () => null })
})

describe('外观', () => {
  it('系统是浅色时，默认仍是深色；手动选过才变', async () => {
    const t = await import('./theme')
    t.initTheme()
    expect([t.themePref(), document.documentElement.dataset.theme]).toEqual(['dark', 'dark'])
    t.setThemePref('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    t.setThemePref('system')
    expect([t.themePref(), document.documentElement.dataset.theme]).toEqual(['system', 'light'])
    t.setThemePref('dark')
    expect([t.themePref(), store.size]).toEqual(['dark', 0])
  })
})
