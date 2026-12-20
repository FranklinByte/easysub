// 内置商家图标库（/api/icons/library）：图标挑选、按名称联想服务都用它
import { useQuery } from '@tanstack/react-query'
import { api } from '@/api/client'
import type { Category } from '@/api/types'

export interface LibraryItem {
  name: string
  domain: string
  website: string
  category: string
  category_label: string
  slug: string
  /** 形如 /api/icons/library/netflix_com.png，无需登录即可访问 */
  icon: string
}

export function useIconLibrary(enabled = true) {
  return useQuery({
    queryKey: ['icons', 'library'],
    queryFn: () => api.get<LibraryItem[]>('/api/icons/library'),
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    enabled,
  })
}

// 图标库分类 → 在用户分类名里查找的关键字（与旧版一致）
const CAT_KEYWORDS: Record<string, string[]> = {
  streaming: ['streaming', '流媒体'], music: ['music', '音乐'], ai: ['ai'], gaming: ['gaming', '游戏'],
  vps: ['vps', '服务器'], carrier: ['carrier', '运营商'], cloud: ['cloud', '云'], software: ['software', '软件'],
  domain: ['domain', '域名'], education: ['education', '教育'], news: ['news', '新闻'],
  fitness: ['fitness', '健身'], membership: ['membership', '会员'],
}

export function categoryForLibrary(key: string, categories: Category[]): number | null {
  const kws = CAT_KEYWORDS[key]
  if (!kws) return null
  for (const kw of kws) {
    const hit = categories.find((c) => {
      const n = c.name.toLowerCase()
      return kw === 'ai' ? /(^|[^a-z])ai([^a-z]|$)/.test(n) : n.includes(kw)
    })
    if (hit) return hit.id
  }
  return null
}

/** 名称联想：先前缀匹配，再包含匹配 */
export function suggest(lib: LibraryItem[], q: string, limit = 6): LibraryItem[] {
  const needle = q.trim().toLowerCase()
  if (!needle) return []
  const exact: LibraryItem[] = []
  const starts: LibraryItem[] = []
  const contains: LibraryItem[] = []
  for (const it of lib) {
    const n = it.name.toLowerCase()
    if (n === needle) exact.push(it)
    else if (n.startsWith(needle) || it.domain.startsWith(needle)) starts.push(it)
    else if (n.includes(needle) || it.domain.includes(needle)) contains.push(it)
    if (starts.length >= limit) break
  }
  return [...exact, ...starts, ...contains].slice(0, limit)
}

// 本 fork：名称里带这些词时用对应图标（和后端 icon_library.ICON_KEYWORDS 一致）
const ICON_KEYWORDS: [RegExp, string][] = [
  [/ultra|gemini|谷歌|google/i, 'google.com'],
  [/gpt|openai/i, 'openai.com'],
  [/claude/i, 'claude.ai'],
]

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 没选图标时按名称猜一个（和后端 icon_for_name 一致）：同名 → 含服务名（5 个字符以上、按词边界）→ 关键词 */
export function guessIcon(lib: LibraryItem[], name: string): LibraryItem | null {
  const q = name.trim().toLowerCase()
  if (!q || !lib.length) return null
  const exact = lib.find((it) => it.name.toLowerCase() === q)
  if (exact) return exact
  const byLength = [...lib].sort((a, b) => b.name.length - a.name.length)
  for (const it of byLength) {
    const n = it.name.toLowerCase()
    if (n.length >= 5 && new RegExp(`(?<![a-z0-9])${escapeRe(n)}(?![a-z0-9])`).test(q)) return it
  }
  for (const [re, domain] of ICON_KEYWORDS) {
    if (re.test(q)) return lib.find((it) => it.domain === domain) || null
  }
  return null
}
