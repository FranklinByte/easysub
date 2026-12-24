"""Telegram 提醒按钮：本 fork 的测试。不联网。"""
import threading
import unittest
from datetime import date, timedelta
from unittest.mock import patch

import httpx
from sqlalchemy.orm import Session, sessionmaker

from app.models import ShareMember, Subscription, User
from app.routers import keeps, notifications, renewals, shares
from app.services import notify, reminders, telegram, telegram_bot
from tests import test_sync

TODAY = date.today()
DUE = TODAY + timedelta(days=1)
TOKEN = "1:test"


class BotTests(unittest.TestCase):
    setUpClass = classmethod(test_sync.SyncTests.setUpClass.__func__)
    make_engine = test_sync.SyncTests.make_engine
    tearDown = test_sync.SyncTests.tearDown

    def setUp(self):
        test_sync.SyncTests.setUp(self)
        for r in (shares.router, keeps.router, renewals.router, notifications.router):
            self.client.app.include_router(r)
        self.client.headers.update(self.headers)
        p = patch.object(telegram_bot.database, "SessionLocal", sessionmaker(self.engine)); p.start(); self.addCleanup(p.stop)
        self.calls = []
        with Session(self.engine) as db:
            notify.apply_config(db.get(User, 1), {"telegram": {"enabled": True, "bot_token": TOKEN, "chat_id": "77"}})
            notify.apply_config(db.get(User, 2), {"telegram": {"enabled": True, "bot_token": TOKEN, "chat_id": "88"}})
            common = dict(user_id=1, amount=30, currency="CNY", cycle="day", cycle_count=30, start_date=TODAY, next_renewal_date=DUE)
            db.add_all([
                Subscription(id=1, name="vps", auto_renew=False, **common),
                Subscription(id=2, name="合租车", auto_renew=True, **common),
                Subscription(id=3, name="手机卡", auto_renew=False, keep_action="sms", keep_from="today", **common),
                *[ShareMember(id=i, user_id=1, subscription_id=2, name=n, amount=90, currency="CNY", cycle="day", cycle_count=30, next_due_date=DUE)
                  for i, n in ((1, "amy_01"), (2, "ben"))],
            ])
            db.commit()
            self.rows = telegram_bot.keyboard(reminders.collect(db, db.get(User, 1), TODAY))

    def press(self, data, chat=77, sender=77):
        """按下当前键盘上的一个按钮，并让键盘变成机器人改过的样子。"""
        self.calls.clear()
        telegram_bot.handle(TOKEN, {"update_id": 1, "callback_query": {"id": "q", "data": data, "from": {"id": sender}, "message": {
            "message_id": 5, "chat": {"id": chat}, "reply_markup": {"inline_keyboard": self.rows}}}}, lambda m, p: self.calls.append((m, p)))
        for method, payload in self.calls:
            if method == "editMessageReplyMarkup":
                self.rows = payload["reply_markup"]["inline_keyboard"]
        return self.calls[0][1]["text"]

    def labels(self):
        return [b["text"] for row in self.rows for b in row]

    def data(self, text):
        return next(b["callback_data"] for row in self.rows for b in row if text in b["text"])

    def sub(self, i):
        return self.client.get(f"/api/subscriptions/{i}").json()

    def test_buttons_skip_auto_charged_and_fit_telegram_limits(self):
        self.assertEqual(self.labels(), ["标记已付 vps", "标记已保号 手机卡", "合租车 这 2 人都收了", "标记已收 amy_01 ¥90", "标记已收 ben ¥90"])
        self.assertTrue(all(len(b["callback_data"].encode()) <= 64 for row in self.rows for b in row))

    def test_pay_twice_counts_once_and_can_be_undone(self):
        pay = self.data("vps")
        self.assertIn("已记下：vps 已付", self.press(pay))
        self.assertEqual(self.sub(1)["next_renewal_date"], (DUE + timedelta(days=30)).isoformat())
        self.assertIn("已经处理过了", self.press(pay))
        self.assertEqual(len(self.client.get("/api/subscriptions/1/renewals").json()), 1)
        self.assertIn("已撤销", self.press(self.data("vps 已付")))
        self.assertEqual((self.sub(1)["next_renewal_date"], self.labels()[0]), (DUE.isoformat(), "标记已付 vps"))
        self.assertIn("找不到", self.press("undo:r:1"))

    def test_done_on_the_web_first(self):
        self.client.post("/api/subscriptions/1/renew", json={"mode": "due"})
        self.assertIn("已经处理过了", self.press(self.data("vps")))
        self.assertTrue(self.labels()[0].startswith("✓ vps 已处理"))
        self.assertEqual(len(self.client.get("/api/subscriptions/1/renewals").json()), 1)

    def test_undo_refuses_when_something_newer_exists(self):
        self.press(self.data("vps"))
        undo = self.data("vps 已付")
        self.client.post("/api/subscriptions/1/renew", json={"mode": "due"})
        self.assertIn("请到网页", self.press(undo))
        self.assertEqual(len(self.client.get("/api/subscriptions/1/renewals").json()), 2)

    def test_members_one_by_one_all_and_undo(self):
        self.press(self.data("标记已收 ben"))
        self.assertIn("1 人的车费都收到了", self.press(self.data("都收了")))
        self.assertEqual([x for x in self.labels() if "收" in x and "保号" not in x], ["✓ amy_01 已收 ¥90 · 撤销", "✓ ben 已收 ¥90 · 撤销"])
        self.press(self.data("amy_01"))
        members = {m["name"]: (m["payment_count"], m["next_due_date"]) for m in self.client.get("/api/members").json()}
        self.assertEqual(members, {"amy_01": (0, DUE.isoformat()), "ben": (1, (DUE + timedelta(days=30)).isoformat())})

    def test_sim_keep_and_undo(self):
        self.press(self.data("手机卡"))
        self.assertEqual(self.sub(3)["next_renewal_date"], (TODAY + timedelta(days=30)).isoformat())
        self.press(self.data("手机卡"))
        self.assertEqual((self.sub(3)["next_renewal_date"], self.client.get("/api/subscriptions/3/keep-logs").json()), (DUE.isoformat(), []))

    def test_only_the_owner_can_press(self):
        pay = self.data("vps")
        for chat, sender in ((99, 99), (77, 99)):
            self.assertIn("只有", self.press(pay, chat, sender))
        self.assertIn("找不到", self.press(pay, 88, 88))            # 另一个用户拿不到别人的订阅
        self.assertEqual(self.sub(1)["next_renewal_date"], DUE.isoformat())
        with Session(self.engine) as db:                            # 群组：只认 Admin ID
            notify.apply_config(db.get(User, 1), {"telegram": {"enabled": True, "bot_token": TOKEN, "chat_id": "-100"}}); db.commit()
        self.assertIn("只有", self.press(pay, -100, 77))
        with Session(self.engine) as db:
            notify.apply_config(db.get(User, 1), {"telegram": {"enabled": True, "bot_token": TOKEN, "chat_id": "-100", "admin_id": "77"}}); db.commit()
        self.assertIn("已记下", self.press(pay, -100, 77))

    def test_test_message_has_a_working_button(self):
        with patch.object(telegram, "call") as call, patch.object(notify.outbound, "validate_config"):
            self.assertEqual(self.client.post("/api/notifications/test", json={"channel": "telegram"}).status_code, 200)
        self.rows = call.call_args.args[2]["reply_markup"]["inline_keyboard"]
        self.assertIn("按钮能用", self.press("test"))
        self.assertEqual(self.labels(), ["✓ 按钮能用"])

    def test_garbage_does_not_break_anything(self):
        for data in ("", "pay", "pay:x:y", "undo:z:1", "done", "all:1", "got:999:20270101", "pay:1:20261340"):
            self.assertTrue(self.press(data))
        telegram_bot.handle(TOKEN, {"update_id": 2, "message": {"text": "hi"}}, self.fail)

    def test_poller_acknowledges_updates_and_survives_errors(self):
        seen, done = [], threading.Event()
        request = httpx.Request("POST", "https://api.telegram.org/bot1:test/getUpdates")
        script = [httpx.ConnectError("down"), {"result": [{"update_id": 41, "message": {"text": "hi"}}]},
                  httpx.HTTPStatusError("conflict", request=request, response=httpx.Response(409, request=request))]

        def call(token, method, payload, *a):
            seen.append(payload.get("offset"))
            step = script.pop(0)
            if isinstance(step, Exception):
                raise step
            return step
        poller = telegram_bot._Poller(TOKEN, None, None)

        def wait(seconds):
            if seconds == 300:
                poller.stopping.set(); done.set()
            return True
        with patch.object(telegram, "call", side_effect=call), patch.object(poller.stopping, "wait", side_effect=wait), \
                self.assertLogs("easysub.telegram_bot", "WARNING") as logs:
            poller.start(); self.assertTrue(done.wait(5)); poller.join(5)
        self.assertEqual(seen, [None, None, 42])
        self.assertEqual(len(poller.recent), 1)
        self.assertNotIn(TOKEN, "".join(logs.output))

    def test_reminder_message_carries_the_buttons(self):
        with patch.object(telegram, "call") as call, patch.object(notify.outbound, "validate_config"), Session(self.engine) as db:
            from datetime import datetime
            self.assertEqual(reminders.process_user(db, db.get(User, 1), datetime.now(), force=True)["sent"], 1)
        payload = call.call_args.args[2]
        self.assertEqual(payload["reply_markup"]["inline_keyboard"], self.rows)
        self.assertIn("vps", payload["text"])


if __name__ == "__main__":
    unittest.main()
