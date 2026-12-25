"""每日合并提醒、自动顺延、续费记录、收支和异地备份：本 fork 的测试。"""
import unittest
from datetime import date, datetime, timedelta
from unittest.mock import patch

from sqlalchemy import create_engine, delete, select, update
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app import crypto, migrate
from app.backup_crypto import decrypt_backup
from app.database import Base
from app.models import ExchangeRate, NotificationLog, RenewalLog, ReminderRun, ShareMember, Subscription, User
from app.routers import admin, bundles, dashboard, keeps, notifications, renewals, reports, shares
from app.services import autobackup, notify, reminders, scheduler
from tests import test_sync

D = date


def at(day: date, hour=9, minute=0) -> datetime:
    return datetime(day.year, day.month, day.day, hour, minute)


class StageTests(unittest.TestCase):
    def test_stage_catches_up_and_keeps_nagging(self):
        got = {d: reminders.stage(d, (7, 3, 1, 0)) for d in (9, 7, 6, 3, 2, 1, 0, -1, -2, -3, -6, -7, -13, -14, -400)}
        self.assertEqual(got, {9: None, 7: 7, 6: 7, 3: 3, 2: 3, 1: 1, 0: 0, -1: -1, -2: -1, -3: -3, -6: -3, -7: -7, -13: -7, -14: -14, -400: -399})
        self.assertEqual(reminders.stage(0, (7,)), 0)              # 没勾「当天」也会提醒
        self.assertEqual(reminders.stage(-10, (7,), 10), -10)      # 宽限期最后一天单独提醒一次
        self.assertIsNone(reminders.stage(-11, (7,), 10))

    def test_plain_keeps_underscores_in_names(self):
        self.assertEqual(reminders.plain("*今天* 收 " + reminders.esc("@some_name *x*")), "今天 收 @some_name *x*")

    def test_contact_becomes_message_links(self):
        url = "https://www.nodeseek.com/notification#/message?mode=talk&to=12345"
        text = reminders.contact_md("a_b@example.com · NodeSeek 12345 · TG @x_y [1](z)")
        self.assertEqual(text, f"a\\_b@example.com · [NodeSeek 12345]({url}) · TG @x\\_y \\[1](z)")  # @x_y 太短，不是 TG 用户名
        self.assertEqual(reminders.plain(text), f"a_b@example.com · NodeSeek 12345 {url} · TG @x_y [1](z)")
        self.assertEqual(reminders.contact_md("NodeSeek 12345678901"), "NodeSeek 12345678901")
        tg = reminders.contact_md("a@example.com，TG @some_one")
        self.assertEqual(tg, "a@example.com，[TG @some_one](https://t.me/some_one)")
        self.assertEqual(reminders.plain(tg), "a@example.com，TG @some_one https://t.me/some_one")


class DailyReminderTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.sessions = sessionmaker(self.engine)
        self.sent, self.down = [], set()
        for p in (patch.object(reminders.database, "SessionLocal", self.sessions), patch.object(notify, "dispatch", self.dispatch)):
            p.start(); self.addCleanup(p.stop)
        self.addCleanup(self.engine.dispose)
        with self.sessions() as db:
            db.add(User(id=1, username="alice", email="a@example.com", password_hash="x", notify_config={"telegram": {"enabled": True}}))
            db.commit()

    def dispatch(self, user, subject, plain, text_md=None, only_channels=None, event="reminder", buttons=None):
        out = []
        self.buttons = buttons
        for ch in only_channels or {"telegram"}:
            ok = ch not in self.down
            if ok:
                self.sent.append((ch, subject, text_md))
            out.append({"channel": ch, "ok": ok})
        return out

    def add(self, *rows):
        with self.sessions() as db:
            db.add_all(rows); db.commit()

    def sub(self, **kw):
        base = dict(id=1, user_id=1, name="合租车1", amount=1000, currency="CNY", cycle="month", cycle_count=1, auto_renew=False,
                    start_date=D(2026, 12, 12), next_renewal_date=D(2027, 1, 12), billing_anchor_day=12, remind_days_before="7,3,1,0")
        return Subscription(**{**base, **kw})

    def days(self, start, end, skip=()):
        """逐日 09:00 跑，返回发出提醒的日期。"""
        out, day = [], start
        while day <= end:
            n = len(self.sent)
            if day not in skip:
                reminders.tick(at(day))
            if len(self.sent) > n:
                out.append(day.isoformat()[5:])
            day += timedelta(days=1)
        return out

    def test_everything_for_a_day_is_one_message(self):
        self.add(self.sub(), *[ShareMember(user_id=1, subscription_id=1, name=n, amount=300, currency="CNY", next_due_date=D(2027, 1, 12))
                               for n in ("amy01", "ben02", "cat_03")],
                 ShareMember(user_id=1, subscription_id=1, name="空位", amount=100, vacant=True, next_due_date=None))
        reminders.tick(at(D(2027, 1, 9)))
        reminders.tick(at(D(2027, 1, 9), 9, 5))
        self.assertEqual(len(self.sent), 1)
        text = self.sent[0][2]
        self.assertIn("付 合租车1 ¥1,000，要手动续费", text)
        self.assertIn("amy01 ¥300、ben02 ¥300、cat\\_03 ¥300，共 ¥900", text)
        self.assertNotIn("空位", text)

    def test_manual_subscription_keeps_reminding_until_renewed(self):
        self.add(self.sub())
        self.assertEqual(self.days(D(2027, 1, 1), D(2027, 2, 3)),
                         ["01-05", "01-09", "01-11", "01-12", "01-13", "01-15", "01-19", "01-26", "02-02"])

    def test_missed_day_is_caught_up(self):
        self.add(self.sub())
        self.assertEqual(self.days(D(2027, 1, 1), D(2027, 1, 12), skip={D(2027, 1, 9)}), ["01-05", "01-10", "01-11", "01-12"])
        # 同一天里：09:00 服务没在跑，下午起来也会补
        self.add(self.sub(id=2, name="VPS", next_renewal_date=D(2027, 3, 8)))
        n = len(self.sent)
        reminders.tick(at(D(2027, 3, 1), 8, 59)); self.assertEqual(len(self.sent), n)
        reminders.tick(at(D(2027, 3, 1), 15, 20)); self.assertEqual(len(self.sent), n + 1)

    def test_quiet_hours_delay_but_never_drop(self):
        self.add(self.sub(), self.sub(id=2, name="VPS", next_renewal_date=D(2027, 1, 6)))
        quiet = [True]
        with patch.object(notify, "in_quiet_hours", lambda user: quiet[0]):
            reminders.tick(at(D(2027, 1, 5)))                       # VPS 明天到期照常发，Ultra 先压着
            self.assertEqual(len(self.sent), 1)
            self.assertNotIn("合租车1", self.sent[0][2])
            reminders.tick(at(D(2027, 1, 5), 9, 30)); self.assertEqual(len(self.sent), 1)
            quiet[0] = False
            reminders.tick(at(D(2027, 1, 5), 12)); reminders.tick(at(D(2027, 1, 5), 12, 5))
        self.assertEqual(len(self.sent), 2)
        self.assertIn("合租车1", self.sent[1][2])
        self.assertNotIn("VPS", self.sent[1][2])

    def test_failed_channel_retries_with_backoff_without_resending_others(self):
        with self.sessions() as db:
            db.get(User, 1).notify_config = {"telegram": {"enabled": True}, "email": {"enabled": True}}; db.commit()
        self.add(self.sub(next_renewal_date=D(2027, 1, 5)))
        self.down = {"email"}
        reminders.tick(at(D(2027, 1, 5))); reminders.tick(at(D(2027, 1, 5), 9, 0))
        self.assertEqual([c for c, *_ in self.sent], ["telegram"])
        self.down = set()
        reminders.tick(at(D(2027, 1, 5), 9, 5)); reminders.tick(at(D(2027, 1, 5), 9, 10))
        self.assertEqual([c for c, *_ in self.sent], ["telegram", "email"])
        self.down = {"telegram", "email"}
        with self.sessions() as db:
            db.get(Subscription, 1).next_renewal_date = D(2027, 1, 6); db.commit()
        for minute in range(0, 24 * 60 - 9 * 60, 5):
            reminders.tick(at(D(2027, 1, 6)) + timedelta(minutes=minute))
        with self.sessions() as db:
            self.assertEqual({r.attempts for r in db.scalars(select(ReminderRun).where(ReminderRun.day == D(2027, 1, 6)))}, {5})

    def test_auto_renew_rolls_forward_and_says_so(self):
        self.add(self.sub(auto_renew=True, start_date=D(2026, 10, 31), next_renewal_date=D(2027, 1, 31), billing_anchor_day=31))
        self.assertEqual(self.days(D(2027, 1, 31), D(2027, 2, 20)), ["01-31", "02-01"])
        self.assertIn("自动扣款", self.sent[0][2])
        self.assertIn("已自动扣款 ¥1,000，下次 2月28日", self.sent[1][2])
        reminders.tick(at(D(2027, 4, 2)))                                # 停机两个月也会一期一期补齐
        with self.sessions() as db:
            logs = db.scalars(select(RenewalLog).order_by(RenewalLog.id)).all()
            self.assertEqual([(str(x.paid_on), str(x.new_due), x.source) for x in logs],
                             [("2027-01-31", "2027-02-28", "auto"), ("2027-02-28", "2027-03-31", "auto"), ("2027-03-31", "2027-04-30", "auto")])

    def test_sim_text_and_grace(self):
        self.add(self.sub(name="英国 giffgaff", vendor="giffgaff", country="GB", keep_action="sms", keep_detail="发 1 条短信", grace_days=10,
                          amount=0, cycle="day", cycle_count=180, balance=3.2, currency="GBP", next_renewal_date=D(2027, 1, 12), remind_days_before="14,7"))
        self.assertEqual(self.days(D(2026, 12, 25), D(2027, 3, 1)), ["12-29", "01-05", "01-12", "01-13", "01-15", "01-19", "01-22"])
        for part in ("保号 英国 giffgaff：发短信", "怎么做：发 1 条短信", "做完延长 180 天", "余额 3.2 GBP", "今天是宽限期最后一天"):
            self.assertIn(part, self.sent[-1][2])

    def test_dates_and_weekly_digest(self):
        self.add(self.sub(billing_type="one_time", next_renewal_date=None, trial_end=D(2027, 1, 6), card_expiry="01/27", card_last4="4242"))
        self.assertEqual(self.days(D(2027, 1, 1), D(2027, 1, 20)), ["01-01", "01-03", "01-05", "01-06"])   # 换卡一个月只提一次
        self.add(self.sub(id=2, name="VPS", next_renewal_date=D(2027, 2, 20)))
        with self.sessions() as db:
            db.get(User, 1).notify_settings = {"digest_enabled": True, "digest_weekday": 0}; db.commit()
        n = len(self.sent)
        reminders.tick(at(D(2027, 1, 25), 8, 10)); reminders.tick(at(D(2027, 1, 25), 8, 15))
        self.assertEqual([s for _, s, _ in self.sent[n:]], ["小账房：本周汇总"])
        self.assertIn("VPS", self.sent[-1][2])


class ApiTests(unittest.TestCase):
    setUpClass = classmethod(test_sync.SyncTests.setUpClass.__func__)
    make_engine = test_sync.SyncTests.make_engine
    tearDown = test_sync.SyncTests.tearDown

    def setUp(self):
        test_sync.SyncTests.setUp(self)
        for r in (shares.router, bundles.router, keeps.router, renewals.router, reports.router, dashboard.router, notifications.router, admin.router):
            self.client.app.include_router(r)
        self.client.headers.update(self.headers)

    def make_sub(self, **extra):
        r = self.client.post("/api/subscriptions", json={"name": "VPS", "amount": 100, "currency": "CNY", "start_date": "2026-01-31",
                                                         "next_renewal_date": "2027-01-31", **extra})
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_renewals_history_undo_and_validation(self):
        sub = self.make_sub()
        url = f"/api/subscriptions/{sub['id']}"
        r = self.client.post(f"{url}/renew", json={"mode": "due", "amount": 88, "paid_on": "2026-12-20", "note": "黑五"}).json()
        self.assertEqual((r["next_renewal_date"], r["last_renewed_at"]), ("2027-02-28", "2026-12-20"))
        self.client.post(f"{url}/renew", json={"mode": "due"})
        logs = self.client.get(f"{url}/renewals").json()
        self.assertEqual([(x["amount"], x["prev_due"], x["new_due"]) for x in logs], [(100, "2027-02-28", "2027-03-31"), (88, "2027-01-31", "2027-02-28")])
        self.assertFalse(self.client.delete(f"/api/renewals/{logs[1]['id']}").json()["restored"])
        self.assertEqual(self.client.delete(f"/api/renewals/{logs[0]['id']}").json()["next_renewal_date"], "2027-02-28")
        future = (date.today() + timedelta(days=2)).isoformat()
        self.assertEqual(self.client.post(f"{url}/renew", json={"mode": "due", "paid_on": future}).status_code, 422)
        self.assertEqual(self.client.get(f"{url}/renewals", headers=self.other_headers).status_code, 404)

    def test_undoing_auto_renewal_switches_auto_renew_off(self):
        yesterday = date.today() - timedelta(days=1)
        sub = self.make_sub(start_date=(yesterday - timedelta(days=30)).isoformat(), next_renewal_date=yesterday.isoformat(), cycle="day", cycle_count=30)
        with Session(self.engine) as db:
            self.assertEqual(reminders.roll_forward(db, date.today()), 1)
        log = self.client.get(f"/api/subscriptions/{sub['id']}/renewals").json()[0]
        self.assertEqual(log["source"], "auto")
        self.assertTrue(self.client.delete(f"/api/renewals/{log['id']}").json()["auto_renew_off"])
        after = self.client.get(f"/api/subscriptions/{sub['id']}").json()
        self.assertEqual((after["auto_renew"], after["next_renewal_date"]), (False, yesterday.isoformat()))
        with Session(self.engine) as db:
            self.assertEqual(reminders.roll_forward(db, date.today()), 0)

    def test_dashboard_and_cashflow_count_income(self):
        sub = self.make_sub(name="合租车1", amount=1000)
        url = f"/api/subscriptions/{sub['id']}/members"
        a = self.client.post(url, json={"name": "a", "amount": 340}).json()
        self.client.post(url, json={"name": "b", "amount": 1000, "cycle_count": 2})
        self.client.post(url, json={"name": "空位", "amount": 100, "vacant": True})
        dash = self.client.get("/api/dashboard").json()
        self.assertEqual((dash["month_spend"], dash["month_income"], dash["month_net"], dash["channels_enabled"]), (1000, 840, -160, 0))
        self.client.post(f"/api/members/{a['id']}/pay", json={"mode": "due"})
        self.client.post(f"/api/subscriptions/{sub['id']}/renew", json={"mode": "due"})
        flow = self.client.get("/api/reports/cashflow", params={"months": 3}).json()
        self.assertEqual((flow["monthly_net"], len(flow["months"])), (-160, 3))
        self.assertEqual({k: flow["months"][-1][k] for k in ("paid", "received", "net")}, {"paid": 1000, "received": 340, "net": -660})

    def test_history_keeps_the_rate_of_the_day(self):
        def rates(cny):
            with Session(self.engine) as db:
                db.execute(delete(ExchangeRate))
                db.add_all([ExchangeRate(base="USD", quote=q, rate=v) for q, v in (("USD", 1), ("CNY", cny))])
                db.commit()
        flow = lambda: {k: self.client.get("/api/reports/cashflow").json()["months"][-1][k] for k in ("paid", "received")}
        rates(7)
        sub = self.make_sub(name="母号", amount=20, currency="USD")
        m = self.client.post(f"/api/subscriptions/{sub['id']}/members", json={"name": "a", "amount": 10, "currency": "USD"}).json()
        self.client.post(f"/api/subscriptions/{sub['id']}/renew", json={"mode": "due"})
        self.client.post(f"/api/members/{m['id']}/pay", json={"mode": "due"})
        self.assertEqual(flow(), {"paid": 140, "received": 70})
        rates(6)
        self.assertEqual(flow(), {"paid": 140, "received": 70})            # 历史不变
        self.assertEqual(self.client.get("/api/dashboard").json()["month_spend"], 120)   # 现在的月费按新汇率
        member = self.client.get("/api/members").json()[0]
        self.assertEqual((member["total_paid_in_base"], member["amount_in_base"]), (70, 60))
        self.assertEqual(self.client.get("/api/reports/recent-payments").json()["items"][0]["amount_in_base"], 140)
        data = self.client.get("/api/backup/export").json()                 # 备份恢复后也不变
        self.assertEqual(self.client.post("/api/backup/import", json={"data": data, "replace": True}).status_code, 200)
        self.assertEqual(flow(), {"paid": 140, "received": 70})
        with Session(self.engine) as db:                                    # 升级前的旧记录按现在的汇率补一次
            db.execute(update(RenewalLog).values(base_amount=None, base_currency=None))
            db.commit()
        migrate.run_migrations(self.engine)
        rates(5)
        self.assertEqual(flow()["paid"], 120)

    def test_projects_group_by_bundle_and_match_cashflow(self):
        bundle = self.client.post("/api/bundles", json={"name": "机房拼车"}).json()["id"]
        car = self.make_sub(name="合租车1", amount=1000)
        self.client.post(f"/api/subscriptions/{car['id']}/members", json={"name": "a", "amount": 1200})
        # 只收款、自己没有成本的订阅，和两台机器放进同一个组合
        seat = self.make_sub(name="机房座位", amount=0, billing_type="one_time", bundle_id=bundle)
        self.client.post(f"/api/subscriptions/{seat['id']}/members", json={"name": "b", "amount": 90, "cycle_count": 3, "next_due_date": "2027-01-29"})
        self.client.post(f"/api/subscriptions/{seat['id']}/members", json={"name": "空位", "amount": 90, "vacant": True})
        self.make_sub(name="机器月付", amount=20, bundle_id=bundle)
        self.make_sub(name="机器年付", amount=600, cycle="year", bundle_id=bundle)
        self.make_sub(name="自己的", amount=15)
        self.make_sub(name="停用的", amount=999, is_active=False)
        self.make_sub(name="没填价格", amount=0)
        r = self.client.get("/api/reports/projects").json()
        self.assertEqual([(p["name"], p["members"], p["income"], p["cost"], p["net"]) for p in r["projects"]],
                         [("合租车1", 1, 1200, 1000, 200), ("机房拼车", 1, 30, 70, -40)])
        self.assertEqual((r["projects"][1]["sub_id"], [(c["name"], c["monthly"]) for c in r["projects"][1]["costs"]]),
                         (seat["id"], [("机器年付", 50), ("机器月付", 20)]))
        self.assertEqual((r["own"]["cost"], r["own"]["net"], [c["name"] for c in r["own"]["costs"]]), (15, -15, ["自己的"]))
        flow = self.client.get("/api/reports/cashflow").json()
        self.assertEqual(r["total"], {"cost": flow["monthly_cost"], "income": flow["monthly_income"], "net": flow["monthly_net"]})
        self.assertEqual(r["total"]["net"], 145)

    def test_collect_only_project(self):
        today = date.today().isoformat()
        sub = self.make_sub(name="代付网费", amount=50, billing_type="collect", auto_renew=True)
        self.assertEqual((sub["amount"], sub["next_renewal_date"], sub["auto_renew"]), (0, None, False))
        self.client.post(f"/api/subscriptions/{sub['id']}/members", json={"name": "a", "amount": 120, "next_due_date": today})
        car = self.make_sub(name="合租车1")
        self.client.post(f"/api/subscriptions/{car['id']}/members", json={"name": "b", "amount": 30, "next_due_date": today})
        text = self.client.get("/api/notifications/preview").json()["text"]
        self.assertIn("收 代付网费：a ¥120", text)          # 不叫「车费」
        self.assertIn("收 合租车1 车费：b ¥30", text)
        self.assertEqual(self.client.get("/api/reports/category-detail").json()["one_time"], [])   # 不算买断
        self.assertEqual(self.client.post(f"/api/subscriptions/{sub['id']}/renew", json={}).status_code, 400)
        kept = self.client.put(f"/api/subscriptions/{sub['id']}", json={"amount": 9, "next_renewal_date": "2027-05-01"}).json()
        self.assertEqual((kept["amount"], kept["next_renewal_date"]), (0, None))
        self.assertEqual(self.client.post("/api/subscriptions", json={"name": "x", "billing_type": "rent"}).status_code, 422)
        self.assertEqual(self.client.put(f"/api/subscriptions/{car['id']}", json={"billing_type": "rent"}).status_code, 422)

    def test_backup_keeps_renewals_and_admin_can_delete_user_with_members(self):
        sub = self.make_sub()
        self.client.post(f"/api/subscriptions/{sub['id']}/renew", json={"mode": "due", "note": "记录"})
        self.client.post(f"/api/subscriptions/{sub['id']}/members", json={"name": "a", "amount": 1})
        data = self.client.get("/api/backup/export").json()
        self.assertEqual(self.client.post("/api/backup/import", json={"data": data, "replace": True}).status_code, 200)
        new = self.client.get("/api/subscriptions").json()[0]
        logs = self.client.get(f"/api/subscriptions/{new['id']}/renewals").json()
        self.assertEqual((len(logs), logs[0]["note"]), (1, "记录"))
        self.assertTrue(self.client.delete(f"/api/renewals/{logs[0]['id']}").json()["restored"])
        data["subscriptions"][0]["renewals"] = [{"amount": -5}]
        self.assertEqual(self.client.post("/api/backup/import", json={"data": data}).status_code, 400)
        with Session(self.engine) as db:
            db.connection().exec_driver_sql("PRAGMA foreign_keys=ON")
            db.get(User, 2).is_admin = True; db.commit()
        self.assertEqual(self.client.delete("/api/admin/users/1", headers=self.other_headers).status_code, 200)

    def test_preview_and_run_now_only_touch_current_user(self):
        due, seen = date.today().isoformat(), []
        self.make_sub(next_renewal_date=due)
        self.assertEqual(self.client.get("/api/notifications/preview").json()["items"], 1)
        with Session(self.engine) as db:
            for uid in (1, 2):
                db.get(User, uid).notify_config = {"telegram": {"enabled": True}}
            db.commit()
        with patch.object(scheduler.database, "SessionLocal", sessionmaker(self.engine)), \
                patch.object(notify, "dispatch", side_effect=lambda user, *a, **k: seen.append(user.id) or [{"channel": "telegram", "ok": True}]):
            self.assertEqual(self.client.post("/api/notifications/run-scan").json(), {"sent": 1, "failed": 0, "items": 1})
            self.assertEqual(self.client.post("/api/notifications/run-scan").json()["sent"], 0)
        self.assertEqual(seen, [1])

    def test_offsite_backup(self):
        with Session(self.engine) as db:
            db.get(User, 1).is_admin = True; db.commit()
        self.assertEqual(self.client.put("/api/backup/offsite", json={"enabled": True}).status_code, 400)
        self.assertEqual(self.client.put("/api/backup/offsite", json={"enabled": True, "password": "a-long-password"}).status_code, 400)  # 没配 Telegram
        self.assertEqual(self.client.put("/api/backup/offsite", json={"enabled": True}, headers=self.other_headers).status_code, 403)
        with Session(self.engine) as db:
            notify.apply_config(db.get(User, 1), {"telegram": {"enabled": True, "bot_token": "1:test", "chat_id": "9"}}); db.commit()
        self.make_sub()
        state = self.client.put("/api/backup/offsite", json={"enabled": True, "password": "a-long-password"}).json()
        self.assertEqual((state["enabled"], state["has_password"]), (True, True))
        self.assertNotIn("a-long-password", str(state) + str(self.client.get("/api/auth/me").json()))
        now = datetime.now().replace(hour=4, minute=0)
        with patch.object(autobackup.database, "SessionLocal", sessionmaker(self.engine)), patch.object(autobackup, "run_auto_backup"), \
                patch.object(autobackup.telegram, "send_document", side_effect=[RuntimeError("boom"), {"ok": True}]) as send:
            autobackup.tick(now); autobackup.tick(now + timedelta(minutes=5))         # 失败后一小时内不重试
            self.assertEqual(send.call_count, 1)
            self.assertTrue(self.client.get("/api/backup/offsite").json()["last_error"])
            autobackup.tick(now + timedelta(minutes=61)); autobackup.tick(now + timedelta(minutes=66))
            self.assertEqual(send.call_count, 2)
        import json
        content = json.loads(send.call_args.args[2])
        self.assertEqual(decrypt_backup(content, "a-long-password")["users"][0]["subscriptions"][0]["name"], "VPS")
        with Session(self.engine) as db:
            self.assertEqual(crypto.decrypt(db.get(User, 1).offsite_backup["password"]), "a-long-password")
            self.assertEqual(db.scalars(select(NotificationLog)).all(), [])


if __name__ == "__main__":
    unittest.main()
