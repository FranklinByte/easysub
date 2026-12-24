// 车友联系方式里的「NodeSeek 12345」：点编号打开私信，点名字进主页。和后端 app/nodeseek.py 的写法一致。
const MENTION = /NodeSeek\s*(\d{1,10})(?!\d)/gi

export const nodeseekMessageUrl = (uid: string) => `https://www.nodeseek.com/notification#/message?mode=talk&to=${uid}`
export const nodeseekSpaceUrl = (uid: string) => `https://www.nodeseek.com/space/${uid}#/general`

const URL = /(?:https?:\/\/)?(?:www\.)?nodeseek\.com\/(?:space\/(\d{1,10})|notification\S*?[?&]to=(\d{1,10}))[^\s，、；·]*/gi

/** 粘贴进来的对话或主页网址换成「NodeSeek 编号」（后端保存时也会换） */
export const normalizeContact = (contact: string) => contact.replace(URL, (_, a, b) => `NodeSeek ${a || b}`)

export interface ContactPart { text: string; uid?: string }

/** 拆成普通文字和 NodeSeek 编号，按顺序拼起来就是原文 */
export function contactParts(contact: string | null | undefined): ContactPart[] {
  const s = contact || ''
  const out: ContactPart[] = []
  let pos = 0
  for (const m of s.matchAll(MENTION)) {
    if (m.index > pos) out.push({ text: s.slice(pos, m.index) })
    out.push({ text: m[0], uid: m[1] })
    pos = m.index + m[0].length
  }
  if (pos < s.length) out.push({ text: s.slice(pos) })
  return out
}

/** 联系方式里的第一个 NodeSeek 编号 */
export const nodeseekId = (contact: string | null | undefined) => contactParts(contact).find((p) => p.uid)?.uid
