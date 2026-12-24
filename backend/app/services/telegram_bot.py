"""Telegram 提醒里的按钮（本 fork）：点「标记已付 / 已收 / 已保号」直接记账，点错可以撤销。

- 用 getUpdates 长轮询接收点击，不需要公网回调地址。每个启用中的 Bot Token 一个后台线程。
- 只处理发给用户自己聊天的按钮；群组里只认通知页填的 Admin ID。
- 按钮数据带着这一期的日期：这期已经处理过（重复点、或在网页上点过）就不会再记一次。
"""
from __future__ import annotations

import logging
import threading
from collections import deque
from datetime import date

import httpx
from fastapi import HTTPException
from sqlalchemy import select

from app import database, outbound
from app.models import KeepLog, RenewalLog, ShareMember, SharePayment, Subscription, User
from app.services import notify, reminders, telegram
from app.services.sync import lock_account

log = logging.getLogger("easysub.telegram_bot")
POLL_SECONDS = 25
MAX_BUTTONS = 60


# --------------------------------------------------------------------------- #
# 按钮
# --------------------------------------------------------------------------- #
def _btn(text: str, data: str) -> dict:
    return {"text": text[:64], "callback_data": data}


def _day(d: date) -> str:
    return d.strftime("%Y%m%d")


def _parse_day(s: str) -> date:
    return date(int(s[:4]), int(s[4:6]), int(s[6:8]))


def _got_btn(m: ShareMember) -> dict:
    return _btn(f"标记已收 {m.name} {reminders.money(m.amount, m.currency)}", f"got:{m.id}:{_day(m.next_due_date)}")


def _sub_btn(sub: Subscription) -> dict:
    kind, verb = ("keep", "标记已保号") if sub.keep_action else ("pay", "标记已付")
    return _btn(f"{verb} {sub.name}", f"{kind}:{sub.id}:{_day(sub.next_renewal_date)}")


def keyboard(items: list[reminders.Item]) -> list[list[dict]]:
    """一条合并提醒下面的按钮。自动扣款的到期会自己顺延，不需要按钮。"""
    rows: list[list[dict]] = []
    cars: dict[tuple, list[reminders.Item]] = {}
    for i in items:
        if i.kind == "collect":
            cars.setdefault((i.sub.id, i.due), []).append(i)
        elif i.kind == "keep" or (i.kind == "pay" and not i.sub.auto_renew):
            rows.append([_sub_btn(i.sub)])
    for (sub_id, due), group in cars.items():
        if len(group) > 1:
            rows.append([_btn(f"{group[0].sub.name} 这 {len(group)} 人都收了", f"all:{sub_id}:{_day(due)}")])
        rows += [[_got_btn(i.member)] for i in group]
    return rows[:MAX_BUTTONS]


TEST_KEYBOARD = [[_btn("点一下，试试按钮", "test")]]


# --------------------------------------------------------------------------- #
# 点了按钮
# --------------------------------------------------------------------------- #
class Refused(Exception):
    """给用户看的说明；button 不为空时把原按钮换掉。"""

    def __init__(self, text: str, button: dict | None = None):
        super().__init__(text)
        self.button = button


def _own(db, user: User, model, row_id: int):
    row = db.get(model, row_id)
    if row is None or row.user_id != user.id:
        raise Refused("找不到这一条，可能已经删除", _btn("已失效", "done"))
    return row


def _mark_sub(db, user: User, kind: str, sub_id: int, due: date) -> tuple[str, dict]:
    from app.routers.keeps import keep_sub
    from app.routers.subscriptions import RenewIn, renew_sub
    sub = _own(db, user, Subscription, sub_id)
    today = date.today()
    if sub.next_renewal_date != due:
        nxt = reminders.day_label(sub.next_renewal_date, today) if sub.next_renewal_date else "未设"
        raise Refused(f"{sub.name} 这期已经处理过了，下次 {nxt}", _btn(f"✓ {sub.name} 已处理，下次 {nxt}", "done"))
    if kind == "keep":
        entry, verb, undo = keep_sub(sub.id, None, user=user, db=db), "已保号", "k"
    else:
        renew_sub(sub.id, RenewIn(mode="due", paid_on=today), user=user, db=db)
        entry, verb, undo = max(sub.renewals, key=lambda r: r.id), "已付", "r"
    nxt = reminders.day_label(sub.next_renewal_date, today)
    return f"已记下：{sub.name} {verb}，下次 {nxt}", _btn(f"✓ {sub.name} {verb}，下次 {nxt} · 撤销", f"undo:{undo}:{entry.id}")


def _mark_member(db, user: User, member_id: int, due: date) -> tuple[str, dict]:
    from app.routers.shares import pay_member
    from app.schemas import SharePayIn
    m = _own(db, user, ShareMember, member_id)
    if m.vacant or not m.is_active or m.next_due_date != due:
        raise Refused(f"{m.name} 这期已经处理过了", _btn(f"✓ {m.name} 已处理", "done"))
    pay_member(m.id, SharePayIn(mode="due"), user=user, db=db)
    entry = max(m.payments, key=lambda p: p.id)
    paid = reminders.money(entry.amount, entry.currency)
    return (f"已记下：收到 {m.name} {paid}，下次 {reminders.day_label(m.next_due_date, date.today())}",
            _btn(f"✓ {m.name} 已收 {paid} · 撤销", f"undo:p:{entry.id}"))


def _undo(db, user: User, kind: str, entry_id: int) -> tuple[str, dict]:
    """只撤销最近一次；后面又有新记录、或日期改过的，请用户去网页处理，不偷偷删历史。"""
    from app.routers.keeps import delete_keep_log
    from app.routers.renewals import delete_renewal
    from app.routers.shares import delete_payment
    if kind == "p":
        p = _own(db, user, SharePayment, entry_id)
        m = p.member
        if max(x.id for x in m.payments) != p.id or m.next_due_date != p.new_due_date or p.prev_due_date is None:
            raise Refused("之后又改过，请到网页的收款记录里处理")
        delete_payment(p.id, user=user, db=db)
        return f"已撤销，{m.name} 下次缴费日改回 {reminders.day_label(m.next_due_date, date.today())}", _got_btn(m)
    model, logs, remove = (KeepLog, "keep_logs", delete_keep_log) if kind == "k" else (RenewalLog, "renewals", delete_renewal)
    entry = _own(db, user, model, entry_id)
    sub = entry.subscription
    if max(x.id for x in getattr(sub, logs)) != entry.id or sub.next_renewal_date != entry.new_due or entry.prev_due is None:
        raise Refused("之后又改过，请到网页的付款记录里处理")
    remove(entry.id, user=user, db=db)
    return f"已撤销，{sub.name} 改回 {reminders.day_label(sub.next_renewal_date, date.today())}", _sub_btn(sub)


def press(db, user: User, data: str) -> tuple[str, dict[str, dict | None]]:
    """执行一个按钮，返回 (弹出的提示, {原按钮数据: 换成的按钮；None = 去掉})。"""
    try:
        kind, *args = data.split(":")
        if kind == "undo":
            text, button = _undo(db, user, args[0], int(args[1]))
        elif kind in ("pay", "keep"):
            text, button = _mark_sub(db, user, kind, int(args[0]), _parse_day(args[1]))
        elif kind == "got":
            text, button = _mark_member(db, user, int(args[0]), _parse_day(args[1]))
        elif kind == "all":
            sub, due = _own(db, user, Subscription, int(args[0])), _parse_day(args[1])
            swaps: dict[str, dict | None] = {data: None}
            total, waiting = 0, [m for m in sub.members if m.is_active and not m.vacant and m.next_due_date == due]
            for m in waiting:
                key = _got_btn(m)["callback_data"]
                swaps[key] = _mark_member(db, user, m.id, due)[1]
                total += 1
            return (f"已记下：{sub.name} {total} 人的车费都收到了" if total else "这期已经都收过了"), swaps
        elif kind == "test":
            text, button = "按钮能用。以后提醒里点一下，就会直接记下来", _btn("✓ 按钮能用", "done")
        else:
            return "这条已经处理过了", {}
        return text, {data: button}
    except Refused as exc:
        return str(exc), ({data: exc.button} if exc.button else {})
    except HTTPException as exc:
        db.rollback()
        return str(exc.detail), {}
    except (ValueError, IndexError):
        return "这个按钮已经失效，请到网页上操作", {}


def _swap(markup: dict | None, swaps: dict) -> list[list[dict]]:
    rows = []
    for row in (markup or {}).get("inline_keyboard", []):
        new = [swaps.get(b.get("callback_data"), b) for b in row]
        new = [b for b in new if b]
        if new:
            rows.append(new)
    return rows


def _find_user(db, token: str, query: dict) -> User | None:
    chat = str(((query.get("message") or {}).get("chat") or {}).get("id", ""))
    sender = str((query.get("from") or {}).get("id", ""))
    for user in db.scalars(select(User).where(User.is_active.is_(True))).all():
        tg = notify.load_config(user).get("telegram", {})
        if not tg.get("enabled") or tg.get("bot_token") != token or not chat or str(tg.get("chat_id")).strip() != chat:
            continue
        owner = str(tg.get("admin_id") or "").strip() or ("" if chat.startswith("-") else chat)
        return user if sender and sender == owner else None
    return None


def handle(token: str, update: dict, call) -> None:
    """处理一条 update。call(method, payload) 调 Telegram 接口。"""
    query = update.get("callback_query")
    if not query or database.SessionLocal is None:
        return
    db = database.SessionLocal()
    try:
        user = _find_user(db, token, query)
        if user is None:
            text, swaps = "只有这个账号的主人能点。群组里用的话，请先在通知页填 Admin ID", {}
        else:
            text, swaps = press(db, lock_account(db, user.id), str(query.get("data") or ""))
    finally:
        db.close()
    for method, payload in (
        ("answerCallbackQuery", {"callback_query_id": query["id"], "text": text[:200]}),
        ("editMessageReplyMarkup", {"chat_id": query["message"]["chat"]["id"], "message_id": query["message"]["message_id"],
                                    "reply_markup": {"inline_keyboard": _swap(query["message"].get("reply_markup"), swaps)}} if swaps else None),
    ):
        if payload:
            try:
                call(method, payload)
            except Exception as exc:  # noqa: BLE001 记账已经完成，界面没更新不影响结果
                log.warning("Telegram %s 失败：%s", method, outbound.error_summary(exc))


# --------------------------------------------------------------------------- #
# 长轮询线程
# --------------------------------------------------------------------------- #
class _Poller(threading.Thread):
    def __init__(self, token: str, api_base: str | None, proxy: str | None):
        super().__init__(name="telegram-bot", daemon=True)
        self.token, self.api_base, self.proxy = token, api_base, proxy
        self.stopping = threading.Event()
        self.recent: deque = deque(maxlen=20)   # 最近收到的消息，给通知页「获取 Chat ID」用

    def call(self, method: str, payload: dict, timeout: float = 15):
        return telegram.call(self.token, method, payload, self.api_base, self.proxy, timeout)

    def run(self) -> None:
        offset, failures = None, 0
        while not self.stopping.is_set():
            try:
                payload = {"timeout": POLL_SECONDS, "allowed_updates": ["message", "callback_query"]}
                if offset is not None:
                    payload["offset"] = offset
                updates = self.call("getUpdates", payload, POLL_SECONDS + 10).get("result", [])
                failures = 0
            except Exception as exc:  # noqa: BLE001
                failures += 1
                status = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else 0
                if failures in (1, 10):
                    log.warning("接收 Telegram 按钮失败（第 %s 次）：%s", failures, outbound.error_summary(exc))
                # 401/404 令牌无效、409 这个机器人正被别的程序占用：等久一点再试
                self.stopping.wait(300 if status in (401, 404, 409) else min(60, 2 ** min(failures, 6)))
                continue
            for update in updates:
                offset = update["update_id"] + 1
                if update.get("message"):
                    self.recent.append(update)
                try:
                    handle(self.token, update, self.call)
                except Exception:  # noqa: BLE001 一条出错不能让整个机器人停掉
                    log.exception("处理 Telegram 按钮出错")


_pollers: dict[tuple, _Poller] = {}
_guard = threading.Lock()


def sync() -> None:
    """按当前配置启动缺少的、停掉多余的接收线程。启动时、保存通知配置后、以及每 5 分钟调用一次。"""
    if database.SessionLocal is None:
        return
    db = database.SessionLocal()
    try:
        wanted = set()
        for user in db.scalars(select(User).where(User.is_active.is_(True))).all():
            tg = notify.load_config(user).get("telegram", {})
            if tg.get("enabled") and tg.get("bot_token") and tg.get("chat_id"):
                wanted.add((tg["bot_token"], tg.get("api_base") or None, tg.get("proxy") or None))
    finally:
        db.close()
    with _guard:
        for key in [k for k, p in _pollers.items() if k not in wanted or not p.is_alive()]:
            _pollers.pop(key).stopping.set()
        for key in wanted - set(_pollers):
            _pollers[key] = _Poller(*key)
            _pollers[key].start()


def stop() -> None:
    with _guard:
        for p in _pollers.values():
            p.stopping.set()
        _pollers.clear()


def recent_updates(token: str) -> list[dict] | None:
    """正在接收的机器人最近收到的消息；没有在接收时返回 None（可以直接 getUpdates）。"""
    with _guard:
        for key, p in _pollers.items():
            if key[0] == token and p.is_alive():
                return list(p.recent)
    return None
