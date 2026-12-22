// 外观：跟随系统 / 浅色 / 深色。选择存在本机，<html data-theme> 永远是解析后的 light 或 dark。
import { useSyncExternalStore } from 'react'

export type ThemePref = 'system' | 'light' | 'dark'
const KEY = 'easysub.theme'
const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null
const listeners = new Set<() => void>()

export function themePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch { return 'system' }
}

export function resolvedTheme(): 'light' | 'dark' {
  const p = themePref()
  return p === 'system' ? (media?.matches ? 'dark' : 'light') : p
}

function apply() {
  const t = resolvedTheme()
  document.documentElement.dataset.theme = t
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#1b2f8f' : '#1d43d8')
  listeners.forEach((f) => f())
}

export function setThemePref(p: ThemePref) {
  try { if (p === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, p) } catch { /* 隐私模式下只在本次生效 */ }
  apply()
}

export function initTheme() {
  apply()
  media?.addEventListener('change', apply)
}

const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const useThemePref = () => useSyncExternalStore(subscribe, themePref)
export const useResolvedTheme = () => useSyncExternalStore(subscribe, resolvedTheme)
