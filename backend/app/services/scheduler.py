"""定时任务：每日扫描即将到期的订阅并通过 Telegram 提醒。"""
from datetime import date, datetime, timezone
from threading import RLock
from functools import wraps

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from sqlalchemy import select

from app import activity, database
from app.config import settings
from app.countries import country_name
from app.models import Category, NotificationLog, PaymentMethod, ShareMember, Subscription, User
from app.services import exchange, notify
from app.services.relations import visible_to

_scheduler: BackgroundScheduler | None = None


def _parse_days(raw: str) -> list[int]:
    out = []
    for part in (raw or "").split(","):
        part = part.strip()
        if part.isdigit():
            out.append(int(part))
    return out


_scan_lock = RLock()


def _serialized(fn):
    @wraps(fn)
    def wrapped(*args, **kwargs):
        with _scan_lock:
            return fn(*args, **kwargs)
    return wrapped


def _send_event(db, sub, user, code, subject, body, text_md=None, retry_only=False):
    now = datetime.now(timezone.utc)
    rows = [row for row in db.scalars(select(NotificationLog).where(
        NotificationLog.subscription_id == sub.id, NotificationLog.days_before == code
    )).all() if row.sent_at and row.sent_at.replace(tzinfo=timezone.utc).astimezone().date() == date.today()]
    if retry_only and not rows:
        return 0, 0
    enabled = {ch for ch, conf in notify.load_config(user).items() if conf.get("enabled")}
    pending = set()
    for channel in enabled:
        history = [r for r in rows if r.channel == channel or r.channel.startswith("multi:")]
        if any(r.status == "sent" for r in history):
            continue
        failures = [r for r in history if r.status == "failed"]
        if failures:
            last = max(r.sent_at for r in failures).replace(tzinfo=timezone.utc)
            if len(failures) >= 5 or (now - last).total_seconds() < min(3600, 60 * 2**(len(failures) - 1)):
                continue
        pending.add(channel)
    if not pending:
        return 0, 0
    results = notify.dispatch(user, subject, body, text_md=text_md, only_channels=pending)
    for result in results:
        db.add(NotificationLog(subscription_id=sub.id, user_id=user.id, days_before=code,
            channel=result["channel"], status="sent" if result.get("ok") else "failed",
            message=text_md or body if result.get("ok") else "通知发送失败，将按渠道重试",
            sent_at=now.replace(tzinfo=None)))
    # Persist every event before moving to the next subscription.
    db.commit()
    return int(any(r.get("ok") for r in results)), int(any(not r.get("ok") for r in results))


@_serialized

def run_reminder_scan(retry_only=False) -> dict:
    """核心扫描逻辑（可被定时器或手动触发调用）。"""
    today = date.today()
    sent, failed = 0, 0
    if database.SessionLocal is None:
        return {"sent": 0, "failed": 0, "skipped": "数据库未配置"}
    db = database.SessionLocal()
    try:
        subs = db.scalars(
            select(Subscription).where(
                Subscription.is_active.is_(True),
                Subscription.billing_type == "recurring",
                Subscription.next_renewal_date.is_not(None),
            )
        ).all()
        for sub in subs:
            user = db.get(User, sub.user_id)
            if not user:
                continue
            # 只要启用了任意一个通知渠道即发送
            cfg = notify.load_config(user)
            if not any(cfg.get(c, {}).get("enabled") for c in notify.CHANNELS):
                continue
            days_left = (sub.next_renewal_date - today).days
            # 免打扰时段：非紧急（>=2 天）提醒暂缓，紧急（今天/明天）仍照常发；
            # 暂缓的提醒不写已发记录，次日扫描会再次评估。
            if days_left >= 2 and notify.in_quiet_hours(user):
                continue
            if sub.keep_action:
                # 本 fork：保号卡单独的提醒节奏和文案（过期后宽限期内也会提醒）
                code = _keep_reminder_code(days_left, sub.remind_days_before, sub.grace_days)
                if code is not None:
                    text_md = _build_keep_text(db, sub, user, days_left)
                    ok, err = _send_event(db, sub, user, code, _keep_subject(sub, days_left),
                        notify._strip_md(text_md), text_md=text_md, retry_only=retry_only)
                    sent += ok
                    failed += err
                continue
            for n in _parse_days(sub.remind_days_before):
                if days_left == n:
                    text_md = _build_text(db, sub, user, days_left)
                    ok, err = _send_event(db, sub, user, n, f"续费提醒：{sub.name}",
                        notify._strip_md(text_md), text_md=text_md, retry_only=retry_only)
                    sent += ok
                    failed += err
        db.commit()
    finally:
        db.close()
    return {"sent": sent, "failed": failed}


@_serialized
def run_date_reminders(retry_only=False) -> dict:
    """试用期结束 / 取消截止 / 付款卡到期 提醒（每日检查）。

    用 NotificationLog.days_before 的哨兵值区分类型并去重：-1 试用、-2 取消、-3 卡到期。
    """
    if database.SessionLocal is None:
        return {"sent": 0, "skipped": "数据库未配置"}
    today = date.today()
    sent = 0
    db = database.SessionLocal()
    try:
        subs = db.scalars(select(Subscription).where(Subscription.is_active.is_(True))).all()
        for sub in subs:
            user = db.get(User, sub.user_id)
            if not user:
                continue
            cfg = notify.load_config(user)
            if not any(cfg.get(c, {}).get("enabled") for c in notify.CHANNELS):
                continue
            events = []  # (code, subject, text)
            if sub.trial_end:
                d = (sub.trial_end - today).days
                if d in (3, 1, 0):
                    when = "今天" if d == 0 else f"还有 {d} 天"
                    events.append((-1, f"试用将结束：{sub.name}",
                                   f"「{sub.name}」的免费试用{when}结束（{sub.trial_end}）。"
                                   f"如不想被自动扣费，请及时取消或确认转正。"))
            if sub.cancel_by:
                d = (sub.cancel_by - today).days
                if d in (3, 1, 0):
                    when = "今天" if d == 0 else f"还有 {d} 天"
                    events.append((-2, f"取消截止：{sub.name}",
                                   f"「{sub.name}」的取消截止日{when}到（{sub.cancel_by}）。"
                                   f"若要取消请在此之前操作。"))
            if sub.card_expiry:
                exp = _card_expiring(sub.card_expiry, today)
                if exp:
                    tail = f"（尾号 {sub.card_last4}）" if sub.card_last4 else ""
                    events.append((-3, f"付款卡将到期：{sub.name}",
                                   f"「{sub.name}」绑定的付款卡{tail}将于 {sub.card_expiry} 到期，"
                                   f"请及时更换，避免自动续费失败。"))
            for code, subject, body in events:
                ok, _ = _send_event(db, sub, user, code, subject, body, retry_only=retry_only)
                sent += ok
        db.commit()
    finally:
        db.close()
    return {"sent": sent}


def _member_reminder_due(days_left: int, remind_raw: str) -> bool:
    """车友催缴：缴费日前按车友设置的天数（默认 3,1,0）提醒；逾期后第 1、3、7 天，之后每 7 天再提醒。"""
    if days_left >= 0:
        return days_left in _parse_days(remind_raw or "3,1,0")
    overdue = -days_left
    return overdue in (1, 3, 7) or (overdue > 7 and overdue % 7 == 0)


@_serialized
def run_member_reminders(retry_only=False) -> dict:
    """车友催缴提醒（本 fork 新增）：只提醒订阅的主人去收钱，不会联系车友本人。

    去重沿用 NotificationLog：days_before 用 -(1000 + 车友 id) 作为事件代码，同一车友每天最多一条。
    """
    if database.SessionLocal is None:
        return {"sent": 0, "failed": 0, "skipped": "数据库未配置"}
    today = date.today()
    sent, failed = 0, 0
    db = database.SessionLocal()
    try:
        members = db.scalars(select(ShareMember).where(
            ShareMember.is_active.is_(True), ShareMember.vacant.is_(False), ShareMember.next_due_date.is_not(None)
        )).all()
        for m in members:
            sub = m.subscription
            if not sub or not sub.is_active:
                continue
            user = db.get(User, m.user_id)
            if not user or sub.user_id != user.id:
                continue
            cfg = notify.load_config(user)
            if not any(cfg.get(c, {}).get("enabled") for c in notify.CHANNELS):
                continue
            days_left = (m.next_due_date - today).days
            if not _member_reminder_due(days_left, m.remind_days_before):
                continue
            if days_left >= 2 and notify.in_quiet_hours(user):
                continue
            amount = f"{m.amount:g} {m.currency}"
            if days_left > 0:
                when, subject = f"还有 {days_left} 天到期（{m.next_due_date}）", f"车费将到期：{m.name} · {sub.name}"
            elif days_left == 0:
                when, subject = f"今天到期（{m.next_due_date}）", f"车费今天到期：{m.name} · {sub.name}"
            else:
                when, subject = f"已逾期 {-days_left} 天（应于 {m.next_due_date} 缴费）", f"车费已逾期：{m.name} · {sub.name}"
            body = f"「{sub.name}」的车友「{m.name}」的车费 {amount} {when}。"
            if m.contact:
                body += f"\n联系方式：{m.contact}"
            body += "\n收到后在「车队」页点「已收款」，下次缴费日会自动顺延。"
            ok, err = _send_event(db, sub, user, -(1000 + m.id), subject, body, retry_only=retry_only)
            sent += ok
            failed += err
        db.commit()
    finally:
        db.close()
    return {"sent": sent, "failed": failed}


KEEP_DEFAULT_DAYS = "14,7,3,1,0"
_KEEP_ACTION_CN = {"topup": "充值", "sms": "发短信", "call": "打电话", "data": "用流量", "spend": "消费一次", "other": "其它"}


def _keep_reminder_code(days_left: int, remind_raw: str, grace_days: int | None) -> int | None:
    """保号卡提醒节奏，返回 NotificationLog 事件代码（None = 今天不提醒）。

    截止日前按卡片设置的天数（空则 14,7,3,1,0）；过期后第 1、3、7 天，之后每 7 天，再加宽限期最后一天，
    一直到宽限期结束（没填宽限期按 30 天）。过期提醒的代码用 -(100 + 过期天数)，避开 -1/-2/-3 和车友的 -1000 段。
    """
    if days_left >= 0:
        days = _parse_days(remind_raw) or _parse_days(KEEP_DEFAULT_DAYS)
        return days_left if days_left in days else None
    overdue = -days_left
    limit = max(1, grace_days if grace_days is not None else 30)
    if overdue > limit:
        return None
    if overdue in (1, 3, 7) or overdue % 7 == 0 or overdue == limit:
        return -(100 + min(overdue, 899))
    return None


def _keep_subject(sub: Subscription, days_left: int) -> str:
    if days_left > 0:
        return f"保号提醒：{sub.name} 还有 {days_left} 天到期"
    if days_left == 0:
        return f"保号提醒：{sub.name} 今天到期"
    return f"保号已过期：{sub.name} 已过期 {-days_left} 天"


def _build_keep_text(db, sub: Subscription, user: User, days_left: int) -> str:
    """保号卡提醒：截止日、要做什么、费用、每次延长多久、余额、宽限期。"""
    unit = _CYCLE_CN.get(sub.cycle, sub.cycle)
    extend = f"{sub.cycle_count or 1} {unit}"
    extend += "（从操作当天起算）" if (sub.keep_from or "today") == "today" else "（从原截止日顺延）"
    if days_left > 0:
        head = f"📱 *保号提醒*｜还有 {days_left} 天到期"
        when = f"还有 *{days_left}* 天"
    elif days_left == 0:
        head = "📱 *保号提醒*｜今天就是截止日"
        when = "⚠️ *今天截止*"
    else:
        head = f"🚨 *保号已过期*｜已过期 {-days_left} 天"
        when = f"⚠️ *已过期 {-days_left} 天*"

    lines = [head, ""]
    lines.append(f"📦 卡：*{_escape_md(sub.name)}*")
    where = " · ".join(x for x in (country_name(sub.country), sub.vendor) if x)
    if where:
        lines.append(f"🌍 {_escape_md(where)}")
    if sub.phone_number:
        lines.append(f"☎️ 号码：{_escape_md(sub.phone_number)}")
    lines.append(f"📅 截止：*{sub.next_renewal_date}*（{when}）")
    action = _KEEP_ACTION_CN.get(sub.keep_action or "", "保号")
    if sub.keep_detail:
        action += f"：{sub.keep_detail}"
    lines.append(f"✅ 怎么保号：{_escape_md(action)}")
    if sub.amount:
        in_base = exchange.convert(db, sub.amount, sub.currency, user.base_currency)
        base_str = f"（≈ {in_base:.2f} {user.base_currency}）" if sub.currency != user.base_currency else ""
        lines.append(f"💰 每次费用：*{sub.amount:g} {sub.currency}*{base_str}")
    lines.append(f"⏩ 每次延长：{extend}")
    if sub.balance is not None:
        on = f"（{sub.balance_on} 更新）" if sub.balance_on else ""
        lines.append(f"💳 余额：{sub.balance:g} {sub.currency}{on}")
    if sub.grace_days is not None:
        if days_left < 0:
            left = sub.grace_days + days_left
            lines.append(f"⏳ 宽限期：还剩 *{max(left, 0)}* 天，之后号码可能被回收" if left > 0
                         else "⏳ 宽限期：*今天是最后一天*，之后号码可能被回收")
        else:
            lines.append(f"⏳ 宽限期：过期后 {sub.grace_days} 天号码会被回收")
    if sub.remark:
        lines.append(f"📝 备注：{_escape_md(sub.remark)}")
    lines.append("")
    lines.append("👉 做完后在「保号」页点「已保号」，截止日会自动顺延。")
    return "\n".join(lines)


def _card_expiring(mmyy: str, today: date) -> bool:
    """卡有效期 MM/YY，若在本月或下月到期则返回 True。"""
    try:
        mm, yy = mmyy.replace(" ", "").split("/")
        m, y = int(mm), 2000 + int(yy) if len(yy) == 2 else int(yy)
        exp_last = date(y + (1 if m == 12 else 0), 1 if m == 12 else m + 1, 1)
        # 到期月的月末 = 下月1号前一天
        from datetime import timedelta
        exp_last = exp_last - timedelta(days=1)
        days = (exp_last - today).days
        return 0 <= days <= 45
    except Exception:  # noqa: BLE001
        return False


def run_weekly_digest() -> dict:
    """每周汇总：把即将续费/已过期的订阅汇总成一条消息推送（按用户设置的星期几）。"""
    if database.SessionLocal is None:
        return {"sent": 0, "skipped": "数据库未配置"}
    today = date.today()
    weekday = today.weekday()  # 0=周一
    sent = 0
    db = database.SessionLocal()
    try:
        users = db.scalars(select(User).where(User.is_active.is_(True))).all()
        for user in users:
            st = user.notify_settings or {}
            if not st.get("digest_enabled"):
                continue
            if int(st.get("digest_weekday", 0)) != weekday:
                continue
            cfg = notify.load_config(user)
            if not any(cfg.get(c, {}).get("enabled") for c in notify.CHANNELS):
                continue
            subs = db.scalars(select(Subscription).where(
                Subscription.user_id == user.id,
                Subscription.is_active.is_(True),
                Subscription.billing_type == "recurring",
                Subscription.next_renewal_date.is_not(None),
            )).all()
            upcoming = sorted(
                [s for s in subs if 0 <= (s.next_renewal_date - today).days <= 30],
                key=lambda s: s.next_renewal_date,
            )
            overdue = [s for s in subs if (s.next_renewal_date - today).days < 0]
            if not upcoming and not overdue:
                continue
            lines = ["📅 *本周订阅汇总*", ""]
            if overdue:
                lines.append(f"⚠️ 已过期 {len(overdue)} 项：")
                for s in overdue[:10]:
                    lines.append(f"· {_escape_md(s.name)}（{s.next_renewal_date}）")
                lines.append("")
            if upcoming:
                lines.append(f"🔔 未来 30 天将续费 {len(upcoming)} 项：")
                for s in upcoming[:15]:
                    dleft = (s.next_renewal_date - today).days
                    lines.append(f"· {_escape_md(s.name)} — {s.next_renewal_date}（{dleft} 天，{s.amount:.2f} {s.currency}）")
            text_md = "\n".join(lines)
            notify.dispatch(user, "本周订阅汇总", _strip_md_local(text_md), text_md=text_md, event="digest")
            sent += 1
    finally:
        db.close()
    return {"sent": sent}


def _strip_md_local(text: str) -> str:
    return notify._strip_md(text)


_CYCLE_CN = {"day": "天", "week": "周", "month": "个月", "year": "年"}


def _escape_md(text: str) -> str:
    """转义 Markdown 中可能破坏排版的下划线/星号，保证名称等原样显示。"""
    if not text:
        return ""
    for ch in ("_", "*", "`", "["):
        text = text.replace(ch, "\\" + ch)
    return text


def _build_text(db, sub: Subscription, user: User, days_left: int) -> str:
    """构造一条信息完整、措辞友好的续费提醒。"""
    amount = f"{sub.amount:.2f} {sub.currency}"
    in_base = exchange.convert(db, sub.amount, sub.currency, user.base_currency)
    base_str = ""
    if abs(in_base - sub.amount) > 1e-6 or sub.currency != user.base_currency:
        base_str = f"（≈ {in_base:.2f} {user.base_currency}）"

    if days_left <= 0:
        when = "⚠️ *今天到期*"
        head = "🔔 *续费提醒*｜今天就到期啦"
    else:
        when = f"还有 *{days_left}* 天"
        head = f"🔔 *续费提醒*｜还有 {days_left} 天到期"

    # 关联信息
    cat = db.scalar(select(Category).where(
        Category.id == sub.category_id, visible_to(Category, user.id)
    )) if sub.category_id else None
    pm = db.scalar(select(PaymentMethod).where(
        PaymentMethod.id == sub.payment_method_id, visible_to(PaymentMethod, user.id)
    )) if sub.payment_method_id else None
    unit = _CYCLE_CN.get(sub.cycle, sub.cycle)
    cycle_str = f"每 {sub.cycle_count} {unit}" if (sub.cycle_count or 1) > 1 else f"每{unit}"

    lines = [head, ""]
    title = _escape_md(sub.name)
    if sub.plan:
        title += f"（{_escape_md(sub.plan)}）"
    lines.append(f"📦 项目：*{title}*")
    if cat:
        lines.append(f"🗂️ 分类：{_escape_md(cat.name)}")
    lines.append(f"📅 到期：*{sub.next_renewal_date}*（{when}）")
    lines.append(f"💰 金额：*{amount}*{base_str} · {cycle_str}")
    if pm:
        lines.append(f"💳 付款：{_escape_md(pm.name)}")
    lines.append(f"🔁 自动续费：{'开' if sub.auto_renew else '关'}")
    if sub.family_members:
        lines.append(f"👨‍👩‍👧 家庭成员：{_escape_md('、'.join(sub.family_members))}")
    if sub.remark:
        lines.append(f"📝 备注：{_escape_md(sub.remark)}")
    if sub.url:
        lines.append(f"🔗 官网：{sub.url}")

    lines.append("")
    if days_left <= 0:
        lines.append("👉 别忘了今天处理一下，保号 / 续费就万无一失～")
    else:
        lines.append("👉 早点安排续费，省心又安心，避免到期失效～")
    return "\n".join(lines)


def retry_failed_notifications():
    run_reminder_scan(retry_only=True)
    run_date_reminders(retry_only=True)
    run_member_reminders(retry_only=True)


def start_scheduler() -> None:
    global _scheduler
    if _scheduler is not None:
        return
    hour, minute = 9, 0
    try:
        hour, minute = (int(x) for x in settings.reminder_scan_time.split(":"))
    except Exception:  # noqa: BLE001
        pass

    _scheduler = BackgroundScheduler(timezone=settings.tz)
    _scheduler.add_job(
        run_reminder_scan,
        CronTrigger(hour=hour, minute=minute),
        id="daily_reminder_scan",
        replace_existing=True,
    )
    # 每天凌晨 4 点刷新汇率
    _scheduler.add_job(
        _refresh_rates_job,
        CronTrigger(hour=4, minute=0),
        id="daily_rate_refresh",
        replace_existing=True,
    )
    # 每天凌晨 3:30 自动整站备份到本地磁盘
    _scheduler.add_job(
        _auto_backup_job,
        CronTrigger(hour=3, minute=30),
        id="daily_auto_backup",
        replace_existing=True,
    )
    # 每天与提醒同一时间检查 试用/取消/卡到期
    _scheduler.add_job(
        run_date_reminders,
        CronTrigger(hour=hour, minute=minute),
        id="daily_date_reminders",
        replace_existing=True,
    )
    # 每天与提醒同一时间检查车友催缴（本 fork）
    _scheduler.add_job(
        run_member_reminders,
        CronTrigger(hour=hour, minute=minute),
        id="daily_member_reminders",
        replace_existing=True,
    )
    # 每天 08:00 检查是否到用户设定的每周汇总日
    _scheduler.add_job(
        run_weekly_digest,
        CronTrigger(hour=8, minute=0),
        id="weekly_digest",
        replace_existing=True,
    )
    _scheduler.add_job(retry_failed_notifications, "interval", minutes=5, id="retry_failed", replace_existing=True, max_instances=1)
    _scheduler.start()


def _auto_backup_job() -> None:
    from app.services import autobackup  # 延迟导入避免循环依赖
    try:
        autobackup.run_auto_backup()
    except Exception:  # noqa: BLE001
        pass


def _refresh_rates_job() -> None:
    if database.SessionLocal is None:
        return
    db = database.SessionLocal()
    try:
        exchange.refresh_rates(db)
    except Exception:  # noqa: BLE001
        pass
    finally:
        db.close()


def shutdown_scheduler() -> None:
    global _scheduler
    if _scheduler:
        _scheduler.shutdown(wait=False)
        _scheduler = None
