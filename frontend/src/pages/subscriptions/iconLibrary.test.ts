import { describe, expect, it } from 'vitest'
import { guessIcon, type LibraryItem } from './iconLibrary'

const item = (name: string, domain: string): LibraryItem => ({
  name, domain, website: `https://${domain}`, category: 'ai', category_label: 'AI', slug: domain.replace(/\./g, '_'),
  icon: `/api/icons/library/${domain.replace(/\./g, '_')}.png`,
})
const LIB = [item('ChatGPT', 'openai.com'), item('Google AI Ultra', 'google.com'), item('Netflix', 'netflix.com'), item('Line', 'line.me')]

describe('guessIcon', () => {
  it('合租母号按关键词配图标', () => {
    expect(guessIcon(LIB, 'Ultra车1')?.domain).toBe('google.com')
    expect(guessIcon(LIB, 'GPT 母号 A')?.domain).toBe('openai.com')
    expect(guessIcon(LIB, 'ChatGPT Team 母号')?.domain).toBe('openai.com')
  })

  it('名称里含服务名（按词边界，太短的不算）', () => {
    expect(guessIcon(LIB, 'Netflix 高级')?.domain).toBe('netflix.com')
    expect(guessIcon(LIB, 'Online backup')).toBeNull()
    expect(guessIcon(LIB, '')).toBeNull()
    expect(guessIcon([], 'Ultra')).toBeNull()
  })
})
