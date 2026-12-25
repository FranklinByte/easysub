// 车友的名字和联系方式：NodeSeek 编号、TG 用户名点了打开私信；有 NodeSeek 编号时，名字进主页
import type { ShareMember, Subscription } from '@/api/types'
import { cn } from '@/lib/cn'
import { copyDun } from './hooks'
import { contactParts, messageTargets, nodeseekId, nodeseekSpaceUrl, type MessageTarget } from '@/lib/contact'

const LINK = 'text-accent-strong underline-offset-2 hover:underline'

export function MemberName({ m, className }: { m: Pick<ShareMember, 'name' | 'contact'>; className?: string }) {
  const uid = nodeseekId(m.contact)
  if (!uid) return <span className={className}>{m.name}</span>
  return <a href={nodeseekSpaceUrl(uid)} target="_blank" rel="noreferrer" title="打开 NodeSeek 主页" className={cn(className, 'hover:underline')}>{m.name}</a>
}

export function MemberContact({ contact, className }: { contact: string | null; className?: string }) {
  if (!contact) return null
  return (
    <div className={className}>
      {contactParts(contact).map((p, i) => (p.target
        ? <a key={i} href={p.target.url} target="_blank" rel="noreferrer" title={`打开 ${p.target.site} 私信`} className={LINK}>{p.text}</a>
        : <span key={i}>{p.text}</span>))}
    </div>
  )
}

const SHORT: Record<MessageTarget['site'], string> = { NodeSeek: 'NodeSeek', Telegram: 'TG' }

/** 只写「私信」的链接，用在不显示联系方式的地方；有两个账号时注明是哪个 */
export function MessageLinks({ m, className }: { m: Pick<ShareMember, 'name' | 'contact'>; className?: string }) {
  const targets = messageTargets(m.contact)
  if (!targets.length) return null
  return (
    <span className={cn('inline-flex gap-x-2 whitespace-nowrap', className)}>
      {targets.map((t) => (
        <a key={t.url} href={t.url} target="_blank" rel="noreferrer" aria-label={`在 ${t.site} 私信 ${m.name}`} className={LINK}>{targets.length > 1 && `${SHORT[t.site]} `}私信</a>
      ))}
    </span>
  )
}

/** 复制催款话术：没有可点的私信链接时（微信、QQ），复制了自己去粘贴 */
export function DunButton({ m, sub, className }: { m: ShareMember; sub: Subscription; className?: string }) {
  return <button type="button" onClick={() => { void copyDun(m, sub) }} className={cn(LINK, 'whitespace-nowrap', className)}>复制话术</button>
}
