"""国家/地区两位代码 → 中文名（与前端 lib/countries.ts 保持一致）。本 fork 新增。"""

COUNTRY_NAMES = {
    "US": "美国",
    "JP": "日本",
    "HK": "香港",
    "SG": "新加坡",
    "TW": "台湾",
    "KR": "韩国",
    "DE": "德国",
    "GB": "英国",
    "FR": "法国",
    "NL": "荷兰",
    "CA": "加拿大",
    "AU": "澳大利亚",
    "RU": "俄罗斯",
    "IN": "印度",
    "TR": "土耳其",
    "MY": "马来西亚",
    "TH": "泰国",
    "VN": "越南",
    "PH": "菲律宾",
    "ID": "印度尼西亚",
    "AE": "阿联酋",
    "BR": "巴西",
    "CH": "瑞士",
    "SE": "瑞典",
    "FI": "芬兰",
    "NO": "挪威",
    "PL": "波兰",
    "IT": "意大利",
    "ES": "西班牙",
    "IE": "爱尔兰",
    "LU": "卢森堡",
    "AT": "奥地利",
    "RO": "罗马尼亚",
    "UA": "乌克兰",
    "KZ": "哈萨克斯坦",
    "IL": "以色列",
    "ZA": "南非",
    "AR": "阿根廷",
    "MX": "墨西哥",
    "CL": "智利",
    "NZ": "新西兰",
    "CN": "中国大陆",
    "MO": "澳门",
}


def country_name(value: str | None) -> str | None:
    if not value:
        return None
    return COUNTRY_NAMES.get(value.upper(), value)
