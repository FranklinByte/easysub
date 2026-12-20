import { describe, expect, it } from 'vitest'
import { channelState, missingFields } from './channels'
import { buildSavePayload, cloneConfig, defaultConfig, normalizeConfig, sameValue } from './types'

describe('normalizeConfig', () => {
  it('fills defaults, keeps server values and unknown keys', () => {
    const c = normalizeConfig({
      ntfy: { enabled: true, topic: 't', token: 'secret-token' },
      email: { host: 'smtp.x', extra_flag: 1 },
      bark: { urls: null },
      webhook: { headers: [{ key: 'A', value: 'b' }, null] },
    })
    expect(c.ntfy).toEqual({ enabled: true, server: 'https://ntfy.sh', topic: 't', token: 'secret-token' })
    expect((c.email as unknown as Record<string, unknown>).extra_flag).toBe(1)
    expect(c.email.port).toBe(465)
    expect(c.bark.urls).toEqual([])
    expect(c.webhook.headers).toEqual([{ key: 'A', value: 'b' }, { key: '', value: '' }])
    expect(c.telegram).toEqual(defaultConfig().telegram)
  })

  it('survives garbage input', () => {
    expect(normalizeConfig(null)).toEqual(defaultConfig())
    expect(normalizeConfig({ qq: 'x', feishu: [] })).toEqual(defaultConfig())
  })
})

describe('buildSavePayload', () => {
  it('sends every other channel exactly as loaded, secrets included', () => {
    const saved = normalizeConfig({
      telegram: { enabled: true, bot_token: '123:abc', chat_id: '42' },
      email: { enabled: true, host: 'smtp.x', password: 'pw', to: 'a@b.c' },
      webhook: { urls: ['https://h'], secret: 's', headers: [{ key: 'Authorization', value: 'Bearer z' }] },
    })
    const draft = cloneConfig(saved)
    draft.gotify = { ...draft.gotify, enabled: true, server: 'https://g', token: 'new' }
    draft.email = { ...draft.email, password: 'unsaved edit' } // 其它渠道没保存的草稿不应被带上
    const payload = buildSavePayload(saved, 'gotify', draft.gotify)
    expect(payload.telegram.bot_token).toBe('123:abc')
    expect(payload.email.password).toBe('pw')
    expect(payload.webhook.secret).toBe('s')
    expect(payload.webhook.headers[0].value).toBe('Bearer z')
    expect(payload.gotify.token).toBe('new')
    expect(Object.keys(payload).sort()).toEqual(Object.keys(defaultConfig()).sort())
  })

  it('an untouched draft produces a payload identical to what was loaded', () => {
    const saved = normalizeConfig({ dingtalk: { enabled: true, url: 'https://d', secret: 'SECxx' } })
    const draft = cloneConfig(saved)
    expect(sameValue(buildSavePayload(saved, 'dingtalk', draft.dingtalk), saved)).toBe(true)
  })
})

describe('missingFields / channelState', () => {
  it('matches backend required fields', () => {
    const c = defaultConfig()
    expect(missingFields('telegram', c.telegram)).toEqual(['Bot Token', 'Chat ID'])
    expect(missingFields('email', { ...c.email, host: 'h', username: 'u', to: 't' })).toEqual([])
    expect(missingFields('qq', { ...c.qq, app_id: 'a', app_secret: 's', user_ids: 'x' })).toEqual([])
    expect(missingFields('wecom', { ...c.wecom, mode: 'app', corp_id: 'c', secret: 's' })).toEqual(['应用ID'])
    expect(missingFields('wecom', { ...c.wecom, url: 'https://q' })).toEqual([])
    expect(missingFields('bark', { ...c.bark, urls: ['  '] })).toEqual(['推送地址'])
  })

  it('derives list states', () => {
    const c = defaultConfig()
    expect(channelState('slack', c.slack)).toBe('empty')
    expect(channelState('slack', { ...c.slack, url: 'https://s' })).toBe('ready')
    expect(channelState('slack', { ...c.slack, url: 'https://s', enabled: true })).toBe('on')
    expect(channelState('slack', { ...c.slack, enabled: true })).toBe('incomplete')
  })
})
