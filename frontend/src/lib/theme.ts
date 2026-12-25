// 外观：默认深色（用户习惯护眼的暗色），也可以手动选浅色或跟随系统。选择存在本机，<html data-theme> 永远是解析后的 light 或 dark。
import { useSyncExternalStore } from 'react'

export type ThemePref = 'dark' | 'light' | 'system'
const KEY = 'easysub.theme'
const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null
const listeners = new Set<() => void>()

export function themePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'system' ? v : 'dark'
  } catch { return 'dark' }
}

export function resolvedTheme(): 'light' | 'dark' {
  const p = themePref()
  return p === 'system' ? (media?.matches ? 'dark' : 'light') : p
}

function apply() {
  const t = resolvedTheme()
  document.documentElement.dataset.theme = t
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#5a2f1f' : '#8a3f1e')
  listeners.forEach((f) => f())
}

export function setThemePref(p: ThemePref) {
  try { if (p === 'dark') localStorage.removeItem(KEY); else localStorage.setItem(KEY, p) } catch { /* 隐私模式下只在本次生效 */ }
  apply()
}

export function initTheme() {
  apply()
  media?.addEventListener('change', apply)
}

const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const useThemePref = () => useSyncExternalStore(subscribe, themePref)
export const useResolvedTheme = () => useSyncExternalStore(subscribe, resolvedTheme)
