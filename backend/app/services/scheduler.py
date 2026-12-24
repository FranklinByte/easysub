"""定时任务。提醒的规则和文案在 reminders.py，这里只管什么时候跑。

提醒、备份都放在每 5 分钟一次的 tick 里，按「今天做过没有」判断：服务正好在整点重启也会在启动后补上。
"""
import logging
from datetime import datetime, timedelta
from threading import RLock

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

from app import database
from app.config import settings
from app.services import exchange, reminders

log = logging.getLogger("easysub.scheduler")
_scheduler: BackgroundScheduler | None = None
_lock = RLock()


def tick(now: datetime | None = None) -> None:
    """每 5 分钟：顺延自动扣款的订阅、发当天还没发的提醒、补做今天的备份。互不影响，一项出错不挡下一项。"""
    from app.services import autobackup, telegram_bot  # 延迟导入避免循环依赖
    now = now or datetime.now()
    with _lock:
        for job in (reminders.tick, autobackup.tick, lambda _now: telegram_bot.sync()):
            try:
                job(now)
            except Exception:  # noqa: BLE001
                log.exception("定时任务 %s 失败，下一轮再试", job.__qualname__)


def run_now(user_id: int) -> dict:
    """手动点「立即检查并发送」：只处理当前用户，不等提醒时间、不管免打扰，今天发过的不重发。"""
    from app.models import User
    if database.SessionLocal is None:
        return {"sent": 0, "failed": 0, "items": 0}
    with _lock:
        db = database.SessionLocal()
        try:
            now = datetime.now()
            reminders.roll_forward(db, now.date())
            return reminders.process_user(db, db.get(User, user_id), now, force=True)
        finally:
            db.close()


def _refresh_rates_job() -> None:
    if database.SessionLocal is None:
        return
    db = database.SessionLocal()
    try:
        exchange.refresh_rates(db)
    except Exception:  # noqa: BLE001
        log.exception("刷新汇率失败")
    finally:
        db.close()


def start_scheduler() -> None:
    global _scheduler
    if _scheduler is not None:
        return
    _scheduler = BackgroundScheduler(timezone=settings.tz, job_defaults={"coalesce": True, "max_instances": 1, "misfire_grace_time": 3600})
    _scheduler.add_job(tick, "interval", minutes=5, id="tick", replace_existing=True,
                       next_run_time=datetime.now(_scheduler.timezone) + timedelta(seconds=20))
    # 汇率接口在 UTC 0 点多发布当天的汇率；0:40 去拿，北京时间就是 8:40，赶在 9 点的提醒前
    _scheduler.add_job(_refresh_rates_job, CronTrigger(hour=0, minute=40, timezone="UTC"), id="daily_rate_refresh", replace_existing=True)
    _scheduler.start()


def running() -> bool:
    return _scheduler is not None


def shutdown_scheduler() -> None:
    global _scheduler
    if _scheduler:
        from app.services import telegram_bot
        telegram_bot.stop()
        _scheduler.shutdown(wait=False)
        _scheduler = None
