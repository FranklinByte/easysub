import { describe, expect, it } from 'vitest'
import { contactParts, messageTargets, nodeseekId, nodeseekSpaceUrl, normalizeContact } from './contact'

const talk = 'https://www.nodeseek.com/notification#/message?mode=talk&to=12345'

describe('联系方式里的私信链接', () => {
  it('NodeSeek 编号和 TG 用户名变成链接，邮箱和其它文字原样保留', () => {
    const s = 'some.one@example.com · QQ 100200300 · NodeSeek 12345 · TG @some_one'
    expect(contactParts(s)).toEqual([
      { text: 'some.one@example.com · QQ 100200300 · ' },
      { text: 'NodeSeek 12345', target: { site: 'NodeSeek', id: '12345', url: talk } },
      { text: ' · ' },
      { text: 'TG @some_one', target: { site: 'Telegram', id: 'some_one', url: 'https://t.me/some_one' } },
    ])
    expect(contactParts(s).map((p) => p.text).join('')).toBe(s)
    expect(messageTargets('@some_one').map((t) => t.id)).toEqual(['some_one'])
    expect(messageTargets('TG@some_one，Telegram：@other_1').map((t) => t.id)).toEqual(['some_one', 'other_1'])
    expect(messageTargets('NodeSeek 12345678901 · @abc · 微信 zhang_88 · a@example.com')).toEqual([])
    expect(contactParts(null)).toEqual([])
  })
  it('只有 NodeSeek 编号才有主页', () => {
    expect(nodeseekId('nodeseek67890')).toBe('67890')
    expect(nodeseekId('TG @some_one')).toBeUndefined()
    expect(nodeseekSpaceUrl('12345')).toBe('https://www.nodeseek.com/space/12345#/general')
  })
  it('粘贴的网址换成文字，别的网址不动', () => {
    expect(normalizeContact(`微信 abc · ${talk} · QQ 1`)).toBe('微信 abc · NodeSeek 12345 · QQ 1')
    expect(normalizeContact(`NodeSeek ${nodeseekSpaceUrl('678')}`)).toBe('NodeSeek 678')
    expect(normalizeContact('QQ 1 · https://t.me/some_one?start=x')).toBe('QQ 1 · TG @some_one')
    expect(normalizeContact('TG：t.me/some_one')).toBe('TG @some_one')
    for (const s of ['https://www.nodeseek.com/post-1-1', 'https://example.com/space/2', 'https://t.me/+AbCdEfGh', 'https://t.me/joinchat/AbCdE', 'https://chat.me/some_one']) {
      expect(normalizeContact(s)).toBe(s)
    }
  })
})
