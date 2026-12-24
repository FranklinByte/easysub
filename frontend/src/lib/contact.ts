// 车友联系方式里的「NodeSeek 12345」「TG @some_name」：点了打开私信；有 NodeSeek 编号的，点名字进主页。
// 和后端 app/contact_links.py 的写法一致。这里不用正则后行断言：老一点的 Safari 不认，整个网页都会打不开。
const NODESEEK_URL = /(?:NodeSeek\s*[:：]?\s*)?(?:https?:\/\/)?(?:www\.)?nodeseek\.com\/(?:space\/(\d{1,10})|notification\S*?[?&]to=(\d{1,10}))[^\s，、；·]*/gi
const TG_URL = /(^|[^A-Za-z0-9.])(?:(?:TG|Telegram)\s*[:：]?\s*)?(?:https?:\/\/)?(?:t|telegram)\.me\/([A-Za-z][A-Za-z0-9_]{4,31})(?![A-Za-z0-9_/])(?:\?[^\s，、；·]*)?/gi
// 邮箱排在最前面：先整个吃掉，免得把 @ 后面的域名当成 Telegram 用户名
const MENTION = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+|NodeSeek\s*(\d{1,10})(?!\d)|(?:(?:TG|Telegram)\s*[:：]?\s*)?@([A-Za-z][A-Za-z0-9_]{4,31})(?![A-Za-z0-9_])/gi

export const nodeseekSpaceUrl = (uid: string) => `https://www.nodeseek.com/space/${uid}#/general`

/** 粘贴进来的网址换成文字：NodeSeek 对话或主页 → 「NodeSeek 编号」，t.me 链接 → 「TG @用户名」（后端保存时也会换） */
export const normalizeContact = (contact: string) => contact
  .replace(NODESEEK_URL, (_, a, b) => `NodeSeek ${a || b}`)
  .replace(TG_URL, (_, pre, name) => `${pre}TG @${name}`)

export interface MessageTarget { site: 'NodeSeek' | 'Telegram'; id: string; url: string }
export interface ContactPart { text: string; target?: MessageTarget }

/** 拆成普通文字和能私信的账号，按顺序拼起来就是原文 */
export function contactParts(contact: string | null | undefined): ContactPart[] {
  const s = contact || ''
  const out: ContactPart[] = []
  let pos = 0
  for (const m of s.matchAll(MENTION)) {
    const [text, uid, tg] = m
    if (!uid && !tg) continue
    if (m.index > pos) out.push({ text: s.slice(pos, m.index) })
    out.push({
      text,
      target: uid
        ? { site: 'NodeSeek', id: uid, url: `https://www.nodeseek.com/notification#/message?mode=talk&to=${uid}` }
        : { site: 'Telegram', id: tg, url: `https://t.me/${tg}` },
    })
    pos = m.index + text.length
  }
  if (pos < s.length) out.push({ text: s.slice(pos) })
  return out
}

export const messageTargets = (contact: string | null | undefined) => contactParts(contact).flatMap((p) => p.target ?? [])

/** 联系方式里的第一个 NodeSeek 编号 */
export const nodeseekId = (contact: string | null | undefined) => messageTargets(contact).find((t) => t.site === 'NodeSeek')?.id
