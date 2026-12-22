import { useEffect, useState } from 'react'
import { cn } from '@/lib/cn'

export function isImageIcon(v: string | null | undefined): v is string {
  return typeof v === 'string' && (v.startsWith('/') || v.startsWith('http') || v.startsWith('data:'))
}

// 没有图标时用名称首字：底色按名称稳定取色，浅色深色两套都用同一组中等明度
const HUES = [210, 250, 285, 330, 12, 35, 165, 190]
function hueOf(name: string) {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) >>> 0
  return HUES[h % HUES.length]
}

/** 订阅图标：图片（上传/图库/网址）、emoji，或名称首字 */
export function SubIcon({ icon, name, size = 40, className }: { icon?: string | null; name?: string | null; size?: number; className?: string }) {
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [icon])
  const label = (name || '?').trim()
  const initial = label.charAt(0).toUpperCase()
  const showImg = isImageIcon(icon) && !broken
  const hue = hueOf(label)
  return (
    <span
      aria-hidden
      className={cn('inline-flex shrink-0 items-center justify-center overflow-hidden', showImg && 'border border-line', className)}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.22),
        background: showImg ? '#ffffff' : icon && !isImageIcon(icon) ? 'var(--color-surface-3)' : `hsl(${hue} 42% 42%)`,
      }}
    >
      {showImg ? (
        <img src={icon} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className="h-[72%] w-[72%] object-contain" />
      ) : icon && !isImageIcon(icon) ? (
        <span style={{ fontSize: size * 0.52, lineHeight: 1 }}>{icon}</span>
      ) : (
        <span className="font-semibold" style={{ fontSize: size * 0.42, color: '#ffffff' }}>{initial}</span>
      )}
    </span>
  )
}
