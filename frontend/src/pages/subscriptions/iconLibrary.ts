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
