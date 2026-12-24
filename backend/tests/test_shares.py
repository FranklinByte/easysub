"""车友（合租成员）与收款记录：本 fork 新增功能的测试。"""
import unittest
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import NotificationLog, SharePayment, ShareMember
from app.routers import shares
from tests import test_sync


class ShareTests(unittest.TestCase):
    setUpClass = classmethod(test_sync.SyncTests.setUpClass.__func__)
    make_engine = test_sync.SyncTests.make_engine
    tearDown = test_sync.SyncTests.tearDown

    def setUp(self):
        test_sync.SyncTests.setUp(self)
        self.client.app.include_router(shares.router)
        self.client.headers.update(self.headers)

    def make_sub(self, **extra):
        body = {"name": "ChatGPT 母号 A", "amount": 200, "currency": "USD", "cycle": "month",
                "start_date": "2026-01-31", "next_renewal_date": "2027-01-31", **extra}
        r = self.client.post("/api/subscriptions", json=body)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_subscription_keeps_vendor_country_and_subscribed_on(self):
        sub = self.make_sub(vendor="搬瓦工", country="US", subscribed_on="2025-03-12")
        self.assertEqual((sub["vendor"], sub["country"], sub["subscribed_on"]), ("搬瓦工", "US", "2025-03-12"))
        r = self.client.post(f"/api/subscriptions/{sub['id']}/renew", json={"mode": "today"})
        self.assertEqual(r.json()["subscribed_on"], "2025-03-12")  # 续费不会动订阅时间
        changed = self.client.put(f"/api/subscriptions/{sub['id']}", json={"country": "JP", "vendor": None})
        self.assertEqual((changed.json()["country"], changed.json()["vendor"]), ("JP", None))

    def test_new_subscription_gets_icon_from_name(self):
        self.assertEqual(self.make_sub(name="Ultra车1")["icon"], "/api/icons/library/google_com.png")
        self.assertEqual(self.make_sub(name="GPT 母号 B")["icon"], "/api/icons/library/openai_com.png")
        self.assertEqual(self.make_sub(name="Netflix 高级")["icon"], "/api/icons/library/netflix_com.png")
        self.assertIsNone(self.make_sub(name="联通保号卡")["icon"])
        self.assertEqual(self.make_sub(name="Ultra车2", icon="🚗")["icon"], "🚗")  # 自己选的图标不动

    def test_member_defaults_pay_and_undo(self):
        sub = self.make_sub()
        r = self.client.post(f"/api/subscriptions/{sub['id']}/members", json={"name": " 小王 ", "amount": 50})
        self.assertEqual(r.status_code, 200, r.text)
        m = r.json()
        self.assertEqual((m["name"], m["currency"], m["next_due_date"]), ("小王", "USD", "2027-01-31"))
        self.assertEqual(self.client.get("/api/subscriptions").json()[0]["member_count"], 1)

        # 月末锚定：1/31 → 2/28 → 3/31
        paid = self.client.post(f"/api/members/{m['id']}/pay", json={"mode": "due"}).json()
        self.assertEqual(paid["next_due_date"], "2027-02-28")
        paid = self.client.post(f"/api/members/{m['id']}/pay", json={"amount": 45, "note": "少给 5 块"}).json()
        self.assertEqual(paid["next_due_date"], "2027-03-31")
        self.assertEqual((paid["payment_count"], paid["total_paid_in_base"]), (2, 95))
        history = self.client.get(f"/api/members/{m['id']}/payments").json()
        self.assertEqual([p["amount"] for p in history], [45, 50])

        # 只有最近一笔会把日期还原
        undone = self.client.delete(f"/api/payments/{history[0]['id']}").json()
        self.assertEqual((undone["next_due_date"], undone["payment_count"]), ("2027-02-28", 1))

        today = self.client.post(f"/api/members/{m['id']}/pay", json={"mode": "today"}).json()
        self.assertGreater(today["next_due_date"], date.today().isoformat())

    def test_pasted_contact_links_are_stored_as_text(self):
        url = f"/api/subscriptions/{self.make_sub()['id']}/members"
        talk = "https://www.nodeseek.com/notification#/message?mode=talk&to=12345"
        long = "someone_with_a_long_address@example.com · QQ 100200300 · " + talk  # 换成编号后才量长度
        m = self.client.post(url, json={"name": "a", "contact": long}).json()
        self.assertEqual(m["contact"], "someone_with_a_long_address@example.com · QQ 100200300 · NodeSeek 12345")
        put = lambda c: self.client.put(f"/api/members/{m['id']}", json={"contact": c})
        self.assertEqual(put("https://www.nodeseek.com/space/678#/general").json()["contact"], "NodeSeek 678")
        self.assertEqual(put("nodeseek.com/space/678，微信 b").json()["contact"], "NodeSeek 678，微信 b")
        self.assertEqual(put("https://www.nodeseek.com/post-1-1").json()["contact"], "https://www.nodeseek.com/post-1-1")
        self.assertEqual(put("QQ 1 · https://t.me/some_one?start=x").json()["contact"], "QQ 1 · TG @some_one")
        self.assertEqual(put("TG：t.me/some_one").json()["contact"], "TG @some_one")
        for other in ("https://t.me/+AbCdEfGh", "https://t.me/joinchat/AbCdE", "https://chat.me/some_one"):
            self.assertEqual(put(other).json()["contact"], other)
        self.assertIsNone(put(None).json()["contact"])
        self.assertEqual(put("x" * 129).status_code, 422)

    def test_vacant_seats(self):
        sub = self.make_sub(name="Ultra车2")
        url = f"/api/subscriptions/{sub['id']}/members"
        self.client.post(url, json={"name": "dora04", "amount": 500})
        seat = self.client.post(url, json={"name": "空位", "amount": 100, "vacant": True, "next_due_date": "2027-01-18"}).json()
        self.assertEqual((seat["vacant"], seat["next_due_date"]), (True, None))  # 空位没有缴费日
        listed = self.client.get(f"/api/subscriptions/{sub['id']}").json()
        self.assertEqual((listed["member_count"], listed["vacant_count"]), (1, 1))
        self.assertEqual(self.client.post(f"/api/members/{seat['id']}/pay").status_code, 400)

        # 有人上车：填上名字和缴费日
        filled = self.client.put(f"/api/members/{seat['id']}", json={"vacant": False, "name": "新车友", "next_due_date": "2027-01-18"}).json()
        self.assertEqual((filled["vacant"], filled["name"], filled["next_due_date"], filled["billing_anchor_day"]),
                         (False, "新车友", "2027-01-18", 18))
        listed = self.client.get(f"/api/subscriptions/{sub['id']}").json()
        self.assertEqual((listed["member_count"], listed["vacant_count"]), (2, 0))
        # 再变回空位会清掉缴费日
        back = self.client.put(f"/api/members/{seat['id']}", json={"vacant": True}).json()
        self.assertEqual((back["vacant"], back["next_due_date"]), (True, None))

        exported = self.client.get("/api/backup/export").json()
        self.assertEqual(sorted(m["vacant"] for m in exported["share_members"]), [False, True])
        self.assertEqual(self.client.post("/api/backup/import", json={"data": exported, "replace": True}).status_code, 200)
        self.assertEqual(sorted(m["vacant"] for m in self.client.get("/api/members").json()), [False, True])

    def test_validation_and_isolation(self):
        sub = self.make_sub()
        url = f"/api/subscriptions/{sub['id']}/members"
        self.assertEqual(self.client.post(url, json={"name": ""}).status_code, 422)
        self.assertEqual(self.client.post(url, json={"name": "x", "cycle": "fortnight"}).status_code, 422)
        self.assertEqual(self.client.post(url, json={"name": "x", "remind_days_before": "3,abc"}).status_code, 422)
        m = self.client.post(url, json={"name": "x"}).json()
        other = {"Authorization": self.other_headers["Authorization"]}
        self.assertEqual(self.client.post(url, json={"name": "y"}, headers=other).status_code, 404)
        self.assertEqual(self.client.put(f"/api/members/{m['id']}", json={"amount": 1}, headers=other).status_code, 404)
        self.assertEqual(self.client.post(f"/api/members/{m['id']}/pay", headers=other).status_code, 404)
        self.assertEqual(self.client.get("/api/members", headers=other).json(), [])
        # 传 null 给不可为空的列视为不修改
        kept = self.client.put(f"/api/members/{m['id']}", json={"name": None, "amount": None, "contact": "wx: abc"}).json()
        self.assertEqual((kept["name"], kept["contact"]), ("x", "wx: abc"))

    def test_deleting_subscription_removes_members_and_payments(self):
        sub = self.make_sub()
        m = self.client.post(f"/api/subscriptions/{sub['id']}/members", json={"name": "小李", "amount": 30}).json()
        self.client.post(f"/api/members/{m['id']}/pay")
        r = self.client.request("DELETE", f"/api/subscriptions/{sub['id']}", json={"password": "test-password"})
        self.assertEqual(r.status_code, 200, r.text)
        with Session(self.engine) as db:
            self.assertEqual(db.scalars(select(ShareMember)).all(), [])
            self.assertEqual(db.scalars(select(SharePayment)).all(), [])

    def test_backup_roundtrip_reattaches_members(self):
        a = self.make_sub(vendor="Vultr", country="JP")
        b = self.make_sub(name="Google Ultra 母号", currency="CNY", amount=1800, cycle="year")
        ma = self.client.post(f"/api/subscriptions/{a['id']}/members", json={"name": "车友甲", "amount": 50}).json()
        self.client.post(f"/api/subscriptions/{b['id']}/members", json={"name": "车友乙", "amount": 450, "cycle": "month", "cycle_count": 3})
        self.client.post(f"/api/members/{ma['id']}/pay", json={"note": "微信"})
        exported = self.client.get("/api/backup/export").json()
        self.assertEqual(len(exported["share_members"]), 2)

        r = self.client.post("/api/backup/import", json={"data": exported, "replace": True})
        self.assertEqual(r.status_code, 200, r.text)
        subs = {s["name"]: s for s in self.client.get("/api/subscriptions").json()}
        self.assertEqual((subs["ChatGPT 母号 A"]["vendor"], subs["ChatGPT 母号 A"]["country"]), ("Vultr", "JP"))
        members = {m["name"]: m for m in self.client.get("/api/members").json()}
        self.assertEqual(members["车友甲"]["subscription_id"], subs["ChatGPT 母号 A"]["id"])
        self.assertEqual(members["车友乙"]["subscription_id"], subs["Google Ultra 母号"]["id"])
        self.assertEqual((members["车友乙"]["cycle_count"], members["车友甲"]["payment_count"]), (3, 1))

        # 旧版备份（没有 id 和 share_members）照样能导入
        legacy = {**exported, "share_members": None}
        for s in legacy["subscriptions"]:
            s.pop("id", None)
        self.assertEqual(self.client.post("/api/backup/import", json={"data": legacy, "replace": True}).status_code, 200)
        self.assertEqual(self.client.get("/api/members").json(), [])

        bad = {**exported, "share_members": [{"name": "x", "subscription_id": "1"}]}
        self.assertEqual(self.client.post("/api/backup/import", json={"data": bad}).status_code, 400)

    def test_notification_log_cleanup_still_works_with_members(self):
        sub = self.make_sub()
        m = self.client.post(f"/api/subscriptions/{sub['id']}/members", json={"name": "z"}).json()
        with Session(self.engine) as db:
            db.add(NotificationLog(subscription_id=sub["id"], user_id=1, days_before=-(1000 + m["id"]), channel="telegram", status="sent"))
            db.commit()
        r = self.client.request("DELETE", f"/api/subscriptions/{sub['id']}", json={"password": "test-password"})
        self.assertEqual(r.status_code, 200, r.text)


if __name__ == "__main__":
    unittest.main()
