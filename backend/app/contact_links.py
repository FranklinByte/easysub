"""车友联系方式里的 NodeSeek 编号和 Telegram 用户名，显示时变成私信链接。本 fork 新增。

存的是「NodeSeek 12345」「TG @some_name」这样的文字。前端对应 frontend/src/lib/contact.ts，两边的写法要一致。
"""
import re

_NODESEEK_URL = re.compile(
    r"(?:NodeSeek\s*[:：]?\s*)?(?:https?://)?(?:www\.)?nodeseek\.com/"
    r"(?:space/(\d{1,10})|notification\S*?[?&]to=(\d{1,10}))[^\s，、；·]*", re.I)
_TG_URL = re.compile(
    r"(?:(?:TG|Telegram)\s*[:：]?\s*)?(?<![A-Za-z0-9.])(?:https?://)?(?:t|telegram)\.me/([A-Za-z][A-Za-z0-9_]{4,31})(?![A-Za-z0-9_/])(?:\?[^\s，、；·]*)?", re.I)
# 邮箱排在最前面：先整个吃掉，免得把 @ 后面的域名当成 Telegram 用户名
_MENTION = re.compile(
    r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+"
    r"|NodeSeek\s*(\d{1,10})(?!\d)"
    r"|(?:(?:TG|Telegram)\s*[:：]?\s*)?@([A-Za-z][A-Za-z0-9_]{4,31})(?![A-Za-z0-9_])", re.I)


def normalize(contact: str | None) -> str | None:
    """粘贴进来的网址换成文字：NodeSeek 对话或主页 → 「NodeSeek 编号」，t.me 链接 → 「TG @用户名」。"""
    if not isinstance(contact, str):
        return contact
    return _TG_URL.sub(r"TG @\1", _NODESEEK_URL.sub(lambda m: f"NodeSeek {m[1] or m[2]}", contact))


def split(contact: str) -> list[tuple[str, str | None]]:
    """拆成 [(文字, 私信网址或 None)]，按顺序拼起来就是原文。"""
    out, pos = [], 0
    for m in _MENTION.finditer(contact):
        if not (m[1] or m[2]):
            continue
        url = f"https://www.nodeseek.com/notification#/message?mode=talk&to={m[1]}" if m[1] else f"https://t.me/{m[2]}"
        out += [(contact[pos:m.start()], None), (m[0], url)]
        pos = m.end()
    return [p for p in [*out, (contact[pos:], None)] if p[0]]
