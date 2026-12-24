// 车友的名字和联系方式：有 NodeSeek 编号时，名字进主页，编号打开私信
import type { ShareMember } from '@/api/types'
import { cn } from '@/lib/cn'
import { contactParts, nodeseekId, nodeseekMessageUrl, nodeseekSpaceUrl } from '@/lib/nodeseek'

export function MemberName({ m, className }: { m: Pick<ShareMember, 'name' | 'contact'>; className?: string }) {
  const uid = nodeseekId(m.contact)
  if (!uid) return <span className={className}>{m.name}</span>
  return <a href={nodeseekSpaceUrl(uid)} target="_blank" rel="noreferrer" title="打开 NodeSeek 主页" className={cn(className, 'hover:underline')}>{m.name}</a>
}

export function MemberContact({ contact, className }: { contact: string | null; className?: string }) {
  if (!contact) return null
  return (
    <div className={className}>
      {contactParts(contact).map((p, i) => (p.uid
        ? <a key={i} href={nodeseekMessageUrl(p.uid)} target="_blank" rel="noreferrer" title="打开 NodeSeek 私信" className="text-accent-strong underline-offset-2 hover:underline">{p.text}</a>
        : <span key={i}>{p.text}</span>))}
    </div>
  )
}

/** 只有「私信」两个字的链接，用在不显示联系方式的地方 */
export function MessageLink({ m, className }: { m: Pick<ShareMember, 'name' | 'contact'>; className?: string }) {
  const uid = nodeseekId(m.contact)
  if (!uid) return null
  return <a href={nodeseekMessageUrl(uid)} target="_blank" rel="noreferrer" aria-label={`在 NodeSeek 私信 ${m.name}`} className={cn('text-accent-strong underline-offset-2 hover:underline', className)}>私信</a>
}
