"""每日提醒引擎（本 fork 重写）。

规则：
- 每个用户、每个渠道一天只发一条，把当天要处理的事合并在一起：付母号、收车费、保号、试用/取消/换卡。
- 按「阶段」而不是「正好还剩 N 天」判断：提前 7、3、1 天、当天，过期第 1、3、7 天及之后每 7 天各是一个阶段，
  没发成的阶段下次会补上。所以服务在提醒时间没运行、或被免打扰压下，都不会漏。
- 自动扣款的订阅到期后自动顺延一个周期并记一笔续费；手动续费的会一直催到你标记为止。
- tick() 每几分钟跑一次，重复执行不会重复发送。
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta

from sqlalchemy import select

from app import contact_links, database
from app.billing import add_cycle
from app.config import APP_NAME, settings
from app.countries import country_name
from app.models import NotificationLog, ReminderRun, RenewalLog, ShareMember, Subscription, User
from app.services import notify

SUB_DEFAULT_DAYS = (7, 3, 1, 0)
MEMBER_DEFAULT_DAYS = (3, 1, 0)
KEEP_DEFAULT_DAYS = (14, 7, 3, 1, 0)
DATE_DAYS = (3, 1, 0)
MAX_ATTEMPTS = 5
MAX_LINES = 40

_KEEP_ACTION_CN = {"topup": "充值", "sms": "发短信", "call": "打电话", "data": "用流量", "spend": "消费一次", "other": "保号"}
AUTO_KEEP = "自动扣费"   # 自动扣费的保号卡：记录的备注，也是提醒里的说法
_CYCLE_CN = {"day": "天", "week": "周", "month": "个月", "year": "年"}
_WEEKDAY_CN = "一二三四五六日"


# --------------------------------------------------------------------------- #
# 阶段
# --------------------------------------------------------------------------- #
def parse_days(raw: str | None) -> list[int]:
    return [int(p) for p in (x.strip() for x in (raw or "").split(",")) if p.isdigit()]


def stage(days_left: int, days, overdue_limit: int | None = None) -> int | None:
    """现在处在哪个提醒阶段：正数/0 = 提前 N 天，负数 = 过期第 N 天；None = 还没到或不再提醒。

    到期当天总会提醒，即使没勾选。overdue_limit：过期超过这么多天就不再提醒（保号卡的宽限期）。
    """
    if days_left >= 0:
        reached = [d for d in {*days, 0} if d >= days_left]
        return min(reached) if reached else None
    overdue = -days_left
    if overdue_limit is not None:
        if overdue > overdue_limit:
            return None
        if overdue == overdue_limit:
            return -overdue
    return -max(n for n in (1, 3, overdue // 7 * 7) if 0 < n <= overdue)


@dataclass
class Item:
    key: str            # 事件唯一键
    kind: str           # pay | collect | keep | date | auto
    due: date
    days_left: int
    sub: Subscription
    code: int           # 写进 NotificationLog.days_before，给通知记录页显示
    text: str           # 一行说明（Markdown 已转义）
    member: ShareMember | None = None
    details: list[str] = field(default_factory=list)

    @property
    def urgent(self) -> bool:
        return self.kind != "auto" and self.days_left <= 1


# --------------------------------------------------------------------------- #
# 文案
# --------------------------------------------------------------------------- #
def esc(text) -> str:
    text = str(text)
    for ch in ("_", "*", "`", "["):
        text = text.replace(ch, "\\" + ch)
    return text


def plain(markdown: str) -> str:
    """给不支持 Markdown 的渠道：链接写成「文字 网址」，去掉加粗标记，再还原转义，@some_name 这类名字里的下划线不能丢。"""
    markdown = re.sub(r"(?<!\\)\[([^\]]*)\]\((https?://[^)\s]+)\)", r"\1 \2", markdown)
    return re.sub(r"\\([_*`\[])", r"\1", re.sub(r"(?<!\\)\*", "", markdown))


def contact_md(contact: str) -> str:
    """联系方式；NodeSeek 编号、TG 用户名变成私信链接。方括号里的文字不用转义（旧版 Markdown 不支持在链接里转义）。"""
    return "".join(f"[{text}]({url})" if url else esc(text) for text, url in contact_links.split(contact))


def money(amount: float, currency: str) -> str:
    n = f"{amount:,.2f}".rstrip("0").rstrip(".")
    return f"¥{n}" if currency == "CNY" else f"{n} {currency}"


def day_label(d: date, today: date) -> str:
    s = f"{d.month}月{d.day}日"
    return s if d.year == today.year else f"{d.year}年{s}"


def left_label(days_left: int) -> str:
    if days_left < 0:
        return f"过期 {-days_left} 天"
    return {0: "今天", 1: "明天"}.get(days_left, f"{days_left} 天后")


# --------------------------------------------------------------------------- #
# 收集今天该提醒的事
# --------------------------------------------------------------------------- #
def _sub_item(sub: Subscription, today: date) -> Item | None:
    due = sub.next_renewal_date
    left = (due - today).days
    st = stage(left, parse_days(sub.remind_days_before) or SUB_DEFAULT_DAYS)
    if st is None:
        return None
    name = esc(sub.name) + (f"（{esc(sub.plan)}）" if sub.plan else "")
    how = "自动扣款" if sub.auto_renew else "要手动续费"
    amount = f" {money(sub.amount, sub.currency)}" if sub.amount else ""
    return Item(f"sub:{sub.id}:{due}:{st}", "pay", due, left, sub, st if st >= 0 else -(100 + min(-st, 899)),
                f"付 {name}{amount}，{how}")


def _keep_item(sub: Subscription, today: date) -> Item | None:
    due = sub.next_renewal_date
    left = (due - today).days
    limit = max(1, sub.grace_days if sub.grace_days is not None else 30)
    st = stage(left, parse_days(sub.remind_days_before) or KEEP_DEFAULT_DAYS, limit)
    if st is None:
        return None
    where = " ".join(x for x in (country_name(sub.country), sub.vendor) if x and x not in sub.name)
    name = esc(sub.name) + (f"（{esc(where)}）" if where else "")
    how = AUTO_KEEP if sub.auto_renew else _KEEP_ACTION_CN.get(sub.keep_action or "", "保号")
    cost = f" {money(sub.amount, sub.currency)}" if sub.amount else ""
    details = []
    if sub.keep_detail:
        details.append(f"怎么做：{esc(sub.keep_detail)}")
    if sub.phone_number:
        details.append(f"号码：{esc(sub.phone_number)}")
    extend = f"{sub.cycle_count or 1} {_CYCLE_CN.get(sub.cycle, sub.cycle)}"
    unknown = sub.keep_action == "other" and not sub.keep_detail   # 只登记了截止日
    extra = ["还没填怎么保号、每次延长多久，去网页补上" if unknown else f"{'扣完' if sub.auto_renew else '做完'}延长 {extend}"]
    if sub.balance is not None:
        extra.append(f"余额 {money(sub.balance, sub.currency)}")
    if sub.grace_days is not None:
        if left < 0:
            rest = sub.grace_days + left
            extra.append(f"宽限期还剩 {rest} 天" if rest > 0 else "今天是宽限期最后一天，之后号码可能被回收")
        else:
            extra.append(f"过期 {sub.grace_days} 天后号码会被回收")
    details.append("，".join(extra))
    return Item(f"keep:{sub.id}:{due}:{st}", "keep", due, left, sub, st if st >= 0 else -(100 + min(-st, 899)),
                f"保号 {name}：{how}{cost}", details=details)


def _member_item(m: ShareMember, today: date) -> Item | None:
    due = m.next_due_date
    left = (due - today).days
    st = stage(left, parse_days(m.remind_days_before) or MEMBER_DEFAULT_DAYS)
    if st is None:
        return None
    return Item(f"member:{m.id}:{due}:{st}", "collect", due, left, m.subscription, -(1000 + m.id),
                f"{esc(m.name)} {money(m.amount, m.currency)}", member=m)


def _card_expiring(mmyy: str, today: date) -> bool:
    """卡有效期 MM/YY 的月末在 45 天内。"""
    try:
        mm, yy = mmyy.replace(" ", "").split("/")
        year = 2000 + int(yy) if len(yy) == 2 else int(yy)
        end = date(year + int(mm) // 12, int(mm) % 12 + 1, 1) - timedelta(days=1)
    except (ValueError, AttributeError):
        return False
    return 0 <= (end - today).days <= 45


def _date_items(sub: Subscription, today: date) -> list[Item]:
    out = []
    name = esc(sub.name)
    for kind, code, due, text in (
        ("trial", -1, sub.trial_end, f"{name} 的免费试用结束，不想被扣费就先取消"),
        ("cancel", -2, sub.cancel_by, f"{name} 要取消的话，最晚这天操作"),
    ):
        if due and (due - today).days >= 0:
            st = stage((due - today).days, DATE_DAYS)
            if st is not None:
                out.append(Item(f"{kind}:{sub.id}:{due}:{st}", "date", due, (due - today).days, sub, code, text))
    if sub.card_expiry and _card_expiring(sub.card_expiry, today):
        tail = f"（尾号 {esc(sub.card_last4)}）" if sub.card_last4 else ""
        out.append(Item(f"card:{sub.id}:{sub.card_expiry}:{today:%Y%m}", "date", today, 2, sub, -3,
                        f"{name} 绑定的付款卡{tail} {esc(sub.card_expiry)} 到期，记得换卡"))
    return out


def collect(db, user: User, today: date) -> list[Item]:
    items: list[Item] = []
    subs = db.scalars(select(Subscription).where(
        Subscription.user_id == user.id, Subscription.is_active.is_(True)
    )).all()
    for sub in subs:
        if sub.billing_type == "recurring" and sub.next_renewal_date:
            item = _keep_item(sub, today) if sub.keep_action else _sub_item(sub, today)
            if item:
                items.append(item)
        items += _date_items(sub, today)
        for m in sub.members:
            if m.user_id == user.id and m.is_active and not m.vacant and m.next_due_date:
                item = _member_item(m, today)
                if item:
                    items.append(item)
        for log in sub.renewals[-3:]:
            if log.source == "auto" and log.new_due and 0 <= (today - log.paid_on).days <= 7:
                items.append(Item(f"auto:{log.id}", "auto", log.paid_on, 99, sub, 0,
                                  f"{esc(sub.name)} {day_label(log.paid_on, today)} 已自动扣款 {money(log.amount, log.currency)}，"
                                  f"下次 {day_label(log.new_due, today)}"))
        for log in sub.keep_logs[-3:]:
            if log.note == AUTO_KEEP and log.new_due and 0 <= (today - log.done_on).days <= 7:
                items.append(Item(f"autokeep:{log.id}", "auto", log.done_on, 99, sub, 0,
                                  f"{esc(sub.name)} {day_label(log.done_on, today)} 已自动扣费保号，下次 {day_label(log.new_due, today)}"))
    return sorted(items, key=lambda i: (i.due, i.sub.id, {"pay": 0, "collect": 1}.get(i.kind, 2), i.key))


# --------------------------------------------------------------------------- #
# 合并成一条
# --------------------------------------------------------------------------- #
def compose(items: list[Item], today: date) -> tuple[str, str]:
    """返回 (标题, Markdown 正文)。同一辆车同一天要收的车友合成一行。"""
    sections = [
        ("已过期，尽快处理", [i for i in items if i.kind != "auto" and i.days_left < 0]),
        ("今天", [i for i in items if i.kind != "auto" and i.days_left == 0]),
        ("接下来", [i for i in items if i.kind != "auto" and i.days_left > 0]),
        ("已自动顺延", [i for i in items if i.kind == "auto"]),
    ]
    lines: list[str] = []
    todo = 0
    for title, group in sections:
        if not group:
            continue
        rows: list[str] = []
        merged: dict[tuple, list[Item]] = {}
        for i in group:
            merged.setdefault((i.due, i.sub.id) if i.kind == "collect" else (i.key,), []).append(i)
        for bucket in merged.values():
            first = bucket[0]
            when = "" if first.days_left == 0 or first.kind == "auto" else f"{day_label(first.due, today)}（{left_label(first.days_left)}）"
            if first.kind == "collect":
                people = "、".join(i.text for i in bucket)
                by_cur: dict[str, float] = {}
                for i in bucket:
                    by_cur[i.member.currency] = by_cur.get(i.member.currency, 0) + i.member.amount
                total = "，共 " + " + ".join(money(v, c) for c, v in by_cur.items()) if len(bucket) > 1 else ""
                fee = "" if first.sub.billing_type == "collect" else " 车费"  # 只收款的项目，名字本身就是要收的钱
                text = f"收 {esc(first.sub.name)}{fee}：{people}{total}"
                contacts = [f"{esc(i.member.name)}：{contact_md(i.member.contact)}" for i in bucket if i.member.contact and i.days_left <= 0]
                details = contacts
            else:
                text, details = first.text, first.details
            rows.append(f"• {when} {text}".replace("  ", " "))
            rows += [f"    {d}" for d in details]
            todo += first.kind != "auto"
        lines += [f"*{title}*", *rows, ""]
    if len(lines) > MAX_LINES:
        lines = lines[:MAX_LINES] + ["…还有更多，打开网页查看"]
    head = f"*{today.month}月{today.day}日 周{_WEEKDAY_CN[today.weekday()]}*"
    subject = f"{APP_NAME}：{todo} 件事要处理" if todo else f"{APP_NAME}：有订阅自动顺延了"
    return subject, "\n".join([f"{head}　{subject.split('：')[1]}", "", *lines]).strip()


# --------------------------------------------------------------------------- #
# 自动扣款的订阅：到期后顺延
# --------------------------------------------------------------------------- #
def roll_forward(db, today: date) -> int:
    """自动扣款的订阅过了续费日就顺延到下一期，每期记一笔续费（可在续费记录里撤销）。"""
    rolled = 0
    subs = db.scalars(select(Subscription).where(
        Subscription.is_active.is_(True), Subscription.auto_renew.is_(True), Subscription.billing_type == "recurring",
        Subscription.next_renewal_date.is_not(None), Subscription.next_renewal_date < today,
    )).all()
    for sub in subs:
        for _ in range(400):
            due = sub.next_renewal_date
            if due >= today or (sub.end_date and due > sub.end_date):
                break
            if sub.keep_action:
                from app.routers.keeps import apply_keep  # 延迟导入避免循环依赖
                apply_keep(db, sub, db.get(User, sub.user_id), done_on=due, mode="due", note=AUTO_KEEP)
                rolled += 1
                continue
            new = add_cycle(due, sub.cycle, sub.cycle_count, sub.billing_anchor_day)
            sub.renewals.append(RenewalLog(
                user_id=sub.user_id, paid_on=due, amount=sub.amount, currency=sub.currency, prev_due=due, new_due=new,
                source="auto", undo={"billing_anchor_day": sub.billing_anchor_day, "start_date": sub.start_date.isoformat(),
                                     "last_renewed_at": sub.last_renewed_at.isoformat() if sub.last_renewed_at else None},
            ))
            sub.next_renewal_date, sub.last_renewed_at = new, due
            rolled += 1
    if rolled:
        db.commit()
    return rolled


# --------------------------------------------------------------------------- #
# 发送
# --------------------------------------------------------------------------- #
def scan_time() -> tuple[int, int]:
    try:
        hour, minute = (int(x) for x in settings.reminder_scan_time.split(":"))
        return hour, minute
    except (ValueError, AttributeError):
        return 9, 0


def _run_for(db, user: User, day: date, channel: str) -> ReminderRun:
    run = db.scalar(select(ReminderRun).where(
        ReminderRun.user_id == user.id, ReminderRun.day == day, ReminderRun.channel == channel
    ))
    if run is None:
        run = ReminderRun(user_id=user.id, day=day, channel=channel, status="pending", attempts=0, deferred=False)
        db.add(run)
    return run


def process_user(db, user: User, now: datetime, force: bool = False) -> dict:
    """给一个用户发当天的合并提醒。force=True 是手动点「立即检查」：不等提醒时间、不管免打扰，但发过的不重发。"""
    today = now.date()
    result = {"sent": 0, "failed": 0, "items": 0}
    channels = [c for c, conf in notify.load_config(user).items() if conf.get("enabled")]
    if not channels or (not force and (now.hour, now.minute) < scan_time()):
        return result
    runs = {c: _run_for(db, user, today, c) for c in channels}
    waiting = []
    for channel, run in runs.items():
        if not force:
            if run.status == "sent" and not run.deferred:
                continue
            if run.status == "failed":
                wait = min(3600, 60 * 2 ** max(0, run.attempts - 1))
                if run.attempts >= MAX_ATTEMPTS or (now - run.last_try_at).total_seconds() < wait:
                    continue
        waiting.append(channel)
    if not waiting:
        db.commit()
        return result
    items = collect(db, user, today)
    keys = [i.key for i in items]
    quiet = not force and notify.in_quiet_hours(user)
    for channel in waiting:
        run = runs[channel]
        done = set(db.scalars(select(NotificationLog.event_key).where(
            NotificationLog.user_id == user.id, NotificationLog.channel == channel,
            NotificationLog.status == "sent", NotificationLog.event_key.in_(keys),
        ))) if keys else set()
        pending = [i for i in items if i.key not in done]
        batch = [i for i in pending if i.urgent] if quiet else pending
        deferred = len(batch) < len(pending)
        if not batch:
            run.status, run.deferred = "sent", deferred
            db.commit()
            continue
        subject, text = compose(batch, today)
        from app.services import telegram_bot  # 延迟导入避免循环依赖
        outcome = notify.dispatch(user, subject, plain(text), text_md=text, only_channels={channel},
                                  buttons=telegram_bot.keyboard(batch) if channel == "telegram" else None)
        ok = bool(outcome and outcome[0].get("ok"))
        run.status, run.deferred = ("sent" if ok else "failed"), deferred
        run.attempts, run.last_try_at = (run.attempts or 0) + 1, now
        for i in batch:
            db.add(NotificationLog(
                subscription_id=i.sub.id, user_id=user.id, days_before=i.code, channel=channel, event_key=i.key,
                status="sent" if ok else "failed", message=text if ok else "通知发送失败，稍后自动重试", sent_at=datetime.utcnow(),
            ))
        db.commit()  # 每个渠道单独落库，后面的渠道出错也不会重发这一条
        result["sent" if ok else "failed"] += 1
        result["items"] = max(result["items"], len(batch))
    return result


def tick(now: datetime | None = None) -> dict:
    """定时器入口：先顺延自动扣款的订阅，再给每个用户补发当天还没发的提醒。"""
    if database.SessionLocal is None:
        return {"sent": 0, "failed": 0, "skipped": "数据库未配置"}
    now = now or datetime.now()
    total = {"sent": 0, "failed": 0}
    db = database.SessionLocal()
    try:
        roll_forward(db, now.date())
        for user in db.scalars(select(User).where(User.is_active.is_(True))).all():
            r = process_user(db, user, now)
            total["sent"] += r["sent"]
            total["failed"] += r["failed"]
            weekly_digest(db, user, now)
    finally:
        db.close()
    return total


# --------------------------------------------------------------------------- #
# 每周汇总
# --------------------------------------------------------------------------- #
def weekly_digest(db, user: User, now: datetime) -> bool:
    """用户选定的星期几，08:00 之后发一次未来 30 天的汇总；服务当时没运行会在当天稍后补发。"""
    st = user.notify_settings or {}
    today = now.date()
    if not st.get("digest_enabled") or int(st.get("digest_weekday", 0)) != today.weekday() or now.hour < 8:
        return False
    if not any(c.get("enabled") for c in notify.load_config(user).values()):
        return False
    run = _run_for(db, user, today, "_weekly")
    if run.status == "sent" or (run.attempts or 0) >= MAX_ATTEMPTS:
        return False
    subs = [s for s in db.scalars(select(Subscription).where(
        Subscription.user_id == user.id, Subscription.is_active.is_(True), Subscription.billing_type == "recurring",
        Subscription.next_renewal_date.is_not(None),
    )).all() if (s.next_renewal_date - today).days <= 30]
    members = [m for s in subs for m in s.members
               if m.is_active and not m.vacant and m.next_due_date and (m.next_due_date - today).days <= 30]
    if not subs and not members:
        run.status = "sent"
        db.commit()
        return False
    lines = ["*本周汇总：未来 30 天*", ""]
    for s in sorted(subs, key=lambda x: x.next_renewal_date)[:25]:
        left = (s.next_renewal_date - today).days
        lines.append(f"• {day_label(s.next_renewal_date, today)}（{left_label(left)}）{esc(s.name)} {money(s.amount, s.currency)}")
    if members:
        by_cur: dict[str, float] = {}
        for m in members:
            by_cur[m.currency] = by_cur.get(m.currency, 0) + m.amount
        lines += ["", f"要收 {len(members)} 笔，共 " + " + ".join(money(v, c) for c, v in by_cur.items())]
    text = "\n".join(lines)
    results = notify.dispatch(user, f"{APP_NAME}：本周汇总", plain(text), text_md=text, event="digest")
    ok = any(r.get("ok") for r in results)
    run.status, run.attempts, run.last_try_at = ("sent" if ok else "failed"), (run.attempts or 0) + 1, now
    db.commit()
    return ok
