// 服务器常见的国家/地区。订阅的 country 字段存两位代码（JP、US…），也允许自填文字（不在列表里时原样显示）。
// 注意：Windows 不显示国旗 emoji（会变成两个字母），所以界面用 CountryTag（代码小标签 + 中文名），不依赖国旗 emoji。

export interface Country { code: string; name: string }

export const COUNTRIES: Country[] = [
  { code: 'US', name: '美国' }, { code: 'JP', name: '日本' }, { code: 'HK', name: '香港' }, { code: 'SG', name: '新加坡' },
  { code: 'TW', name: '台湾' }, { code: 'KR', name: '韩国' }, { code: 'DE', name: '德国' }, { code: 'GB', name: '英国' },
  { code: 'FR', name: '法国' }, { code: 'NL', name: '荷兰' }, { code: 'CA', name: '加拿大' }, { code: 'AU', name: '澳大利亚' },
  { code: 'RU', name: '俄罗斯' }, { code: 'IN', name: '印度' }, { code: 'TR', name: '土耳其' }, { code: 'MY', name: '马来西亚' },
  { code: 'TH', name: '泰国' }, { code: 'VN', name: '越南' }, { code: 'PH', name: '菲律宾' }, { code: 'ID', name: '印度尼西亚' },
  { code: 'AE', name: '阿联酋' }, { code: 'BR', name: '巴西' }, { code: 'CH', name: '瑞士' }, { code: 'SE', name: '瑞典' },
  { code: 'FI', name: '芬兰' }, { code: 'NO', name: '挪威' }, { code: 'PL', name: '波兰' }, { code: 'IT', name: '意大利' },
  { code: 'ES', name: '西班牙' }, { code: 'IE', name: '爱尔兰' }, { code: 'LU', name: '卢森堡' }, { code: 'AT', name: '奥地利' },
  { code: 'RO', name: '罗马尼亚' }, { code: 'UA', name: '乌克兰' }, { code: 'KZ', name: '哈萨克斯坦' }, { code: 'IL', name: '以色列' },
  { code: 'ZA', name: '南非' }, { code: 'AR', name: '阿根廷' }, { code: 'MX', name: '墨西哥' }, { code: 'CL', name: '智利' },
  { code: 'NZ', name: '新西兰' }, { code: 'CN', name: '中国大陆' }, { code: 'MO', name: '澳门' },
]

const BY_CODE = new Map(COUNTRIES.map((c) => [c.code, c]))

/** 两位代码 → 中文名；不认识的原样返回（用户自填的文字） */
export function countryName(value: string | null | undefined): string {
  if (!value) return ''
  return BY_CODE.get(value.toUpperCase())?.name ?? value
}

/** 是否是列表里的两位代码 */
export function isKnownCountry(value: string | null | undefined): boolean {
  return !!value && BY_CODE.has(value.toUpperCase())
}

/** 国旗 emoji（macOS / 手机能显示，Windows 会显示成字母），一般用不到 */
export function flagEmoji(code: string): string {
  if (!/^[A-Za-z]{2}$/.test(code)) return ''
  return String.fromCodePoint(...code.toUpperCase().split('').map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65))
}
