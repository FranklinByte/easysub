"""Telegram Bot API 封装。

支持：
- 自定义 Bot Token
- TG API 反代（api_base，默认 https://api.telegram.org）
- HTTP 代理（proxy，如 http://127.0.0.1:7890）
"""
import httpx
from app import outbound

DEFAULT_API_BASE = "https://api.telegram.org"


def _client(proxy: str | None, timeout: float = 15) -> httpx.Client:
    kwargs = {"timeout": timeout}
    if proxy:
        kwargs["proxy"] = proxy
    return outbound.client(**kwargs)


def _url(api_base: str | None, token: str, method: str) -> str:
    base = (api_base or DEFAULT_API_BASE).rstrip("/")
    return f"{base}/bot{token}/{method}"


def call(token: str, method: str, payload: dict, api_base: str | None = None, proxy: str | None = None, timeout: float = 15) -> dict:
    """调用任意 Bot API 方法。"""
    with _client(proxy, timeout) as c:
        resp = c.post(_url(api_base, token, method), json=payload)
        resp.raise_for_status()
        return resp.json()


def get_me(token: str, api_base: str | None = None, proxy: str | None = None) -> dict:
    if not token:
        raise RuntimeError("未配置 Bot Token")
    with _client(proxy) as c:
        resp = c.get(_url(api_base, token, "getMe"))
        resp.raise_for_status()
        return resp.json()


def send_message(
    chat_id: str,
    text: str,
    token: str,
    api_base: str | None = None,
    proxy: str | None = None,
    parse_mode: str = "Markdown",
    buttons: list[list[dict]] | None = None,
) -> dict:
    if not token:
        raise RuntimeError("未配置 Bot Token")
    # 不要链接预览：提醒里的私信链接会带出一大块没用的卡片
    payload = {"chat_id": chat_id, "text": text, "parse_mode": parse_mode, "disable_web_page_preview": True}
    if buttons:
        payload["reply_markup"] = {"inline_keyboard": buttons}
    return call(token, "sendMessage", payload, api_base, proxy)


def send_document(
    chat_id: str, filename: str, content: bytes, token: str, caption: str = "",
    api_base: str | None = None, proxy: str | None = None,
) -> dict:
    """发送文件（异地备份用），静音送达。"""
    with _client(proxy) as c:
        resp = c.post(
            _url(api_base, token, "sendDocument"),
            data={"chat_id": chat_id, "caption": caption[:1024], "disable_notification": "true"},
            files={"document": (filename, content, "application/json")},
        )
        resp.raise_for_status()
        return resp.json()


def get_updates(token: str, api_base: str | None = None, proxy: str | None = None) -> dict:
    """辅助绑定：用户向 Bot 发消息后，从这里读取 chat_id。"""
    if not token:
        raise RuntimeError("未配置 Bot Token")
    with _client(proxy) as c:
        resp = c.get(_url(api_base, token, "getUpdates"))
        resp.raise_for_status()
        return resp.json()
