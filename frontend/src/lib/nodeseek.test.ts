import { describe, expect, it } from 'vitest'
import { contactParts, nodeseekId, nodeseekMessageUrl, nodeseekSpaceUrl, normalizeContact } from './nodeseek'

describe('NodeSeek 联系方式', () => {
  it('只把 NodeSeek 编号变成链接，其它文字原样保留', () => {
    const s = 'a@example.com · QQ 100200300 · NodeSeek 12345 · TG @some_one'
    expect(contactParts(s)).toEqual([{ text: 'a@example.com · QQ 100200300 · ' }, { text: 'NodeSeek 12345', uid: '12345' }, { text: ' · TG @some_one' }])
    expect(contactParts(s).map((p) => p.text).join('')).toBe(s)
    expect(nodeseekId('nodeseek67890')).toBe('67890')
    expect(nodeseekId('NodeSeek 12345678901')).toBeUndefined()
    expect(contactParts('微信 zhang_88')).toEqual([{ text: '微信 zhang_88' }])
    expect(contactParts(null)).toEqual([])
  })
  it('粘贴的对话、主页网址换成编号，别的网址不动', () => {
    expect(normalizeContact(`微信 abc · ${nodeseekMessageUrl('12345')} · QQ 1`)).toBe('微信 abc · NodeSeek 12345 · QQ 1')
    expect(normalizeContact(nodeseekSpaceUrl('678'))).toBe('NodeSeek 678')
    expect(normalizeContact('nodeseek.com/space/678')).toBe('NodeSeek 678')
    expect(normalizeContact('https://www.nodeseek.com/post-1-1 https://example.com/space/2')).toBe('https://www.nodeseek.com/post-1-1 https://example.com/space/2')
  })
  it('私信和主页是两个地址', () => {
    expect(nodeseekMessageUrl('12345')).toBe('https://www.nodeseek.com/notification#/message?mode=talk&to=12345')
    expect(nodeseekSpaceUrl('12345')).toBe('https://www.nodeseek.com/space/12345#/general')
  })
})
