"""汇率的发布时间和刷新时机：本 fork 的测试。"""
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app import seed
from app.database import Base
from app.models import Currency, ExchangeRate
from app.services import exchange, scheduler


class Reply:
    def __init__(self, data):
        self.data = data

    def raise_for_status(self):
        pass

    def json(self):
        return self.data


class ExchangeTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://")
        Base.metadata.create_all(engine)
        self.db = Session(engine)
        self.addCleanup(engine.dispose)
        self.addCleanup(self.db.close)
        p = patch.object(exchange, "_last_try", float("-inf"))
        p.start()
        self.addCleanup(p.stop)

    def reply(self, published=None, **extra):
        data = {"rates": {"USD": 1, "CNY": 7}, **extra}
        if published:
            data["time_last_update_unix"] = int(published.replace(tzinfo=timezone.utc).timestamp())
        return patch.object(exchange.httpx, "get", return_value=Reply(data))

    def test_keeps_publish_time_and_ignores_custom_rates(self):
        published = datetime.utcnow().replace(microsecond=0) - timedelta(hours=30)
        with self.reply(published):
            self.assertEqual(exchange.refresh_rates(self.db), 2)
        self.db.add(ExchangeRate(base="USD", quote="MINE", rate=2, updated_at=datetime.utcnow()))
        self.db.commit()
        self.assertEqual(exchange.rates_date(self.db), published)
        self.assertTrue(exchange.is_stale(self.db))

    def test_missing_bad_or_future_publish_time_means_now(self):
        for extra in ({}, {"time_last_update_unix": "x"}, {"time_last_update_unix": 99999999999}):
            with self.reply(**extra):
                exchange.refresh_rates(self.db)
            self.assertLess(abs(datetime.utcnow() - exchange.rates_date(self.db)), timedelta(seconds=5))

    def test_auto_refresh_only_when_stale_and_at_most_hourly(self):
        old = datetime.utcnow() - timedelta(hours=25)
        with self.reply(old) as get:
            self.assertTrue(exchange.refresh_if_stale(self.db)["refreshed"])   # 没有数据
            self.assertFalse(exchange.refresh_if_stale(self.db)["refreshed"])  # 刚试过，接口还没发新的
            self.assertEqual(get.call_count, 1)
        exchange._last_try = float("-inf")
        with self.reply(datetime.utcnow() - timedelta(hours=2)) as get:
            self.assertTrue(exchange.refresh_if_stale(self.db)["refreshed"])
            exchange._last_try = float("-inf")
            self.assertFalse(exchange.refresh_if_stale(self.db)["refreshed"])  # 当天的已经有了
            self.assertEqual(get.call_count, 1)

    def test_new_builtin_currency_reaches_old_database(self):
        self.db.add_all([Currency(code="CNY", name="人民币", symbol="¥", is_custom=False),
                         Currency(code="AED", name="我加的", symbol="A", is_custom=True, user_id=1)])
        self.db.commit()
        seed.seed_all(self.db)
        seed.seed_all(self.db)
        self.assertEqual((self.db.get(Currency, "IQD").is_custom, self.db.get(Currency, "AED").name), (False, "我加的"))
        self.assertEqual(self.db.query(Currency).count(), len(seed.CURRENCIES))

    def test_daily_job_runs_at_0840_beijing(self):
        with patch.object(scheduler, "_scheduler", None), patch.object(scheduler.BackgroundScheduler, "start"):
            scheduler.start_scheduler()
            trigger = scheduler._scheduler.get_job("daily_rate_refresh").trigger
        beijing = timezone(timedelta(hours=8))
        nxt = trigger.get_next_fire_time(None, datetime(2026, 12, 25, 4, 0, tzinfo=beijing)).astimezone(beijing)
        self.assertEqual((nxt.day, nxt.hour, nxt.minute), (25, 8, 40))


if __name__ == "__main__":
    unittest.main()
