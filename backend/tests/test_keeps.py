"""保号卡与保号记录：本 fork 新增功能的测试。"""
import unittest
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import KeepLog, Subscription, User
from app.routers import keeps
from app.services.scheduler import _build_keep_text, _keep_reminder_code
from tests import test_sync


class KeepTests(unittest.TestCase):
    setUpClass = classmethod(test_sync.SyncTests.setUpClass.__func__)
    make_engine = test_sync.SyncTests.make_engine
    tearDown = test_sync.SyncTests.tearDown

    def setUp(self):
        test_sync.SyncTests.setUp(self)
        self.client.app.include_router(keeps.router)
        self.client.headers.update(self.headers)

    def make_sim(self, **extra):
        body = {"name": "英国 giffgaff", "vendor": "giffgaff", "country": "GB", "phone_number": "+44 7700 900123",
                "keep_action": "sms", "keep_detail": "发 1 条短信到任意号码", "keep_from": "today", "grace_days": 30,
                "amount": 0.06, "currency": "GBP", "cycle": "day", "cycle_count": 180, "auto_renew": False,
                "next_renewal_date": "2027-01-05", "remind_days_before": "14,7,3,1,0", "balance": 3.2, **extra}
        r = self.client.post("/api/subscriptions", json=body)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_sim_fields_and_validation(self):
        sim = self.make_sim()
        self.assertEqual((sim["keep_action"], sim["keep_from"], sim["grace_days"], sim["phone_number"]),
                         ("sms", "today", 30, "+44 7700 900123"))
        self.assertEqual((sim["balance"], sim["balance_on"]), (3.2, date.today().isoformat()))
        bad = {"name": "x", "keep_action": "pray"}
        self.assertEqual(self.client.post("/api/subscriptions", json=bad).status_code, 422)
        self.assertEqual(self.client.post("/api/subscriptions", json={"name": "x", "grace_days": -1}).status_code, 422)
        self.assertEqual(self.client.post("/api/subscriptions", json={"name": "x", "keep_from": "later"}).status_code, 422)
        # 改余额会更新余额日期；不传的保号字段保持原样
        r = self.client.put(f"/api/subscriptions/{sim['id']}", json={"balance": 2.5, "name": "UK giffgaff"})
        self.assertEqual((r.json()["balance"], r.json()["keep_detail"]), (2.5, "发 1 条短信到任意号码"))
        # 上次保号日可以在表单里手填
        other = self.make_sim(name="日本 povo", last_renewed_at="2026-07-09")
        self.assertEqual(other["last_renewed_at"], "2026-07-09")
        r = self.client.put(f"/api/subscriptions/{other['id']}", json={"last_renewed_at": None})
        self.assertIsNone(r.json()["last_renewed_at"])

    def test_keep_today_due_history_and_undo(self):
        sim = self.make_sim()
        done = date.today() - timedelta(days=5)
        r = self.client.post(f"/api/subscriptions/{sim['id']}/keep", json={"done_on": done.isoformat(), "balance": 3.14})
        self.assertEqual(r.status_code, 200, r.text)
        first = r.json()
        self.assertEqual((first["prev_due"], first["new_due"]), ("2027-01-05", (done + timedelta(days=180)).isoformat()))
        self.assertEqual((first["action"], first["amount"], first["currency"], first["balance"]), ("sms", 0.06, "GBP", 3.14))

        # 从原截止日顺延，金额可改
        second = self.client.post(f"/api/subscriptions/{sim['id']}/keep",
                                  json={"mode": "due", "amount": 0, "note": "免费短信"}).json()
        self.assertEqual(second["new_due"], (done + timedelta(days=360)).isoformat())
        history = self.client.get(f"/api/subscriptions/{sim['id']}/keep-logs").json()
        self.assertEqual([h["id"] for h in history], [second["id"], first["id"]])
        sub = self.client.get(f"/api/subscriptions/{sim['id']}").json()
        self.assertEqual((sub["next_renewal_date"], sub["balance"], sub["last_renewed_at"]),
                         (second["new_due"], 3.14, date.today().isoformat()))

        # 删较早的一条不会动截止日；删最近的一条会还原
        self.assertEqual(self.client.delete(f"/api/keep-logs/{first['id']}").json()["restored"], False)
        undone = self.client.delete(f"/api/keep-logs/{second['id']}").json()
        self.assertEqual(undone, {"restored": True, "next_renewal_date": first["new_due"]})

        # 撤销会把上次保号日也改回去；再记一条再撤销，余额、上次保号日都回到原样
        sub = self.client.get(f"/api/subscriptions/{sim['id']}").json()
        self.assertEqual(sub["last_renewed_at"], done.isoformat())
        third = self.client.post(f"/api/subscriptions/{sim['id']}/keep", json={"balance": 1}).json()
        self.client.delete(f"/api/keep-logs/{third['id']}")
        sub = self.client.get(f"/api/subscriptions/{sim['id']}").json()
        self.assertEqual((sub["next_renewal_date"], sub["balance"], sub["last_renewed_at"]),
                         (first["new_due"], 3.14, done.isoformat()))

        future = (date.today() + timedelta(days=3)).isoformat()
        self.assertEqual(self.client.post(f"/api/subscriptions/{sim['id']}/keep", json={"done_on": future}).status_code, 422)

    def test_month_cycle_from_done_day(self):
        sim = self.make_sim(cycle="month", cycle_count=6, keep_action="topup", amount=10, next_renewal_date="2027-01-31")
        log = self.client.post(f"/api/subscriptions/{sim['id']}/keep", json={"done_on": "2026-08-31"}).json()
        self.assertEqual(log["new_due"], "2027-02-28")
        log = self.client.post(f"/api/subscriptions/{sim['id']}/keep", json={"mode": "due"}).json()
        self.assertEqual(log["new_due"], "2027-08-31")  # 月末锚定：从 8/31 起算的卡继续落在月底

    def test_renew_on_sim_is_logged(self):
        sim = self.make_sim()
        r = self.client.post(f"/api/subscriptions/{sim['id']}/renew", json={"mode": "due"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["next_renewal_date"], (date(2027, 1, 5) + timedelta(days=180)).isoformat())
        logs = self.client.get(f"/api/subscriptions/{sim['id']}/keep-logs").json()
        self.assertEqual((len(logs), logs[0]["prev_due"]), (1, "2027-01-05"))
        # 普通订阅续费不记保号记录
        plain = self.client.post("/api/subscriptions", json={"name": "Netflix", "amount": 15}).json()
        self.client.post(f"/api/subscriptions/{plain['id']}/renew", json={"mode": "due"})
        self.assertEqual(self.client.get(f"/api/subscriptions/{plain['id']}/keep-logs").json(), [])

    def test_isolation_and_cascade(self):
        sim = self.make_sim()
        log = self.client.post(f"/api/subscriptions/{sim['id']}/keep").json()
        other = {"Authorization": self.other_headers["Authorization"]}
        self.assertEqual(self.client.post(f"/api/subscriptions/{sim['id']}/keep", headers=other).status_code, 404)
        self.assertEqual(self.client.get(f"/api/subscriptions/{sim['id']}/keep-logs", headers=other).status_code, 404)
        self.assertEqual(self.client.delete(f"/api/keep-logs/{log['id']}", headers=other).status_code, 404)
        r = self.client.request("DELETE", f"/api/subscriptions/{sim['id']}", json={"password": "test-password"})
        self.assertEqual(r.status_code, 200, r.text)
        with Session(self.engine) as db:
            self.assertEqual(db.scalars(select(KeepLog)).all(), [])

    def test_backup_roundtrip_keeps_sim_and_logs(self):
        sim = self.make_sim()
        self.client.post(f"/api/subscriptions/{sim['id']}/keep", json={"note": "发了短信", "balance": 3.14})
        exported = self.client.get("/api/backup/export").json()
        row = exported["subscriptions"][0]
        self.assertEqual((row["keep_action"], len(row["keep_logs"])), ("sms", 1))

        r = self.client.post("/api/backup/import", json={"data": exported, "replace": True})
        self.assertEqual(r.status_code, 200, r.text)
        sub = self.client.get("/api/subscriptions").json()[0]
        self.assertEqual((sub["phone_number"], sub["grace_days"], sub["balance"], sub["keep_from"]),
                         ("+44 7700 900123", 30, 3.14, "today"))
        logs = self.client.get(f"/api/subscriptions/{sub['id']}/keep-logs").json()
        self.assertEqual((len(logs), logs[0]["note"]), (1, "发了短信"))
        # 恢复后的记录照样能撤销
        self.assertTrue(self.client.delete(f"/api/keep-logs/{logs[0]['id']}").json()["restored"])

        legacy = {**exported, "subscriptions": [{k: v for k, v in row.items()
                                                  if k not in ("keep_logs", "keep_action", "balance_on")}]}
        self.assertEqual(self.client.post("/api/backup/import", json={"data": legacy, "replace": True}).status_code, 200)
        bad = {**exported, "subscriptions": [{**row, "keep_logs": [{"amount": -1}]}]}
        self.assertEqual(self.client.post("/api/backup/import", json={"data": bad}).status_code, 400)
        bad = {**exported, "subscriptions": [{**row, "keep_action": "pray"}]}
        self.assertEqual(self.client.post("/api/backup/import", json={"data": bad}).status_code, 400)

    def test_keep_reminder_schedule(self):
        due = [d for d in range(-40, 20) if _keep_reminder_code(d, "14,7,3,1,0", 30) is not None]
        self.assertEqual(due, [-30, -28, -21, -14, -7, -3, -1, 0, 1, 3, 7, 14])
        self.assertEqual(_keep_reminder_code(-3, "", 30), -103)
        self.assertEqual(_keep_reminder_code(5, "", None), None)          # 空设置按默认 14,7,3,1,0
        self.assertEqual(_keep_reminder_code(7, "", None), 7)
        self.assertEqual(_keep_reminder_code(-35, "", None), None)        # 没填宽限期：过期 30 天后不再提醒
        self.assertEqual(_keep_reminder_code(-2, "", 2), -102)            # 宽限期最后一天
        self.assertEqual(_keep_reminder_code(-1, "", 0), -101)            # 宽限期 0 也提醒一次已过期

    def test_keep_reminder_text(self):
        sim = self.make_sim(next_renewal_date=(date.today() - timedelta(days=3)).isoformat())
        with Session(self.engine) as db:
            sub = db.get(Subscription, sim["id"])
            user = db.get(User, sub.user_id)
            text = _build_keep_text(db, sub, user, -3)
        for part in ("保号已过期", "英国 · giffgaff", "发短信：发 1 条短信到任意号码", "180 天（从操作当天起算）",
                     "还剩 *27* 天", "余额：3.2 GBP"):
            self.assertIn(part, text)


if __name__ == "__main__":
    unittest.main()
