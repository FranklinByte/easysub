"""车友联系方式里的 NodeSeek 编号：写成「NodeSeek 12345」，显示时变成私信链接。本 fork 新增。

前端对应 frontend/src/lib/nodeseek.ts，两边的写法要一致。
"""
import re

_SITE = r"(?:https?://)?(?:www\.)?nodeseek\.com/"
_URL = re.compile(_SITE + r"(?:space/(\d{1,10})|notification\S*?[?&]to=(\d{1,10}))[^\s，、；·]*", re.I)
_MENTION = re.compile(r"NodeSeek\s*(\d{1,10})(?!\d)", re.I)


def normalize(contact: str | None) -> str | None:
    """粘贴进来的对话或主页网址，存成「NodeSeek 编号」。"""
    return _URL.sub(lambda m: f"NodeSeek {m[1] or m[2]}", contact) if isinstance(contact, str) else contact


def message_url(uid: str) -> str:
    return f"https://www.nodeseek.com/notification#/message?mode=talk&to={uid}"


def split(contact: str) -> list[tuple[str, str | None]]:
    """拆成 [(文字, 编号或 None)]，按顺序拼起来就是原文。"""
    out, pos = [], 0
    for m in _MENTION.finditer(contact):
        out += [(contact[pos:m.start()], None), (m[0], m[1])]
        pos = m.end()
    return [p for p in [*out, (contact[pos:], None)] if p[0]]
