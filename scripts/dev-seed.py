"""本地开发用：在本地后端（scripts/dev-backend.py）里建一个测试管理员，并灌入一批示例订阅。

    backend/.venv/Scripts/python scripts/dev-seed.py [http://127.0.0.1:8842]

只用于本机开发环境，账号密码就写在这里（不要拿去用在正式服务器上）。重复运行不会重复建账号；
加 --reset-subs 会先删掉这个账号下的全部订阅再重新灌入。
"""
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, timedelta

BASE = next((a for a in sys.argv[1:] if a.startswith("http")), "http://127.0.0.1:8842").rstrip("/")
DEV_USER = "dev"
DEV_EMAIL = "dev@example.com"
DEV_PASSWORD = "dev-easysub-2026"


def call(method, path, body=None, token=None, form=False):
    headers = {"Accept": "application/json"}
    data = None
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if body is not None:
        if form:
            data = urllib.parse.urlencode(body).encode()
            headers["Content-Type"] = "application/x-www-form-urlencoded"
        else:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
    req = urllib.request.Request(BASE + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{method} {path} -> {e.code}: {e.read().decode(errors='replace')}") from None


def main():
    try:
        call("POST", "/api/auth/register", {"username": DEV_USER, "email": DEV_EMAIL, "password": DEV_PASSWORD})
        print("created dev user")
    except RuntimeError as e:
        if "已存在" not in str(e) and "已被使用" not in str(e):
            raise
        print("dev user already exists")
    tok = call("POST", "/api/auth/login", {"username": DEV_USER, "password": DEV_PASSWORD}, form=True)["access_token"]

    subs = call("GET", "/api/subscriptions", token=tok)
    if subs and "--reset-subs" in sys.argv:
        for s in subs:
            call("DELETE", f"/api/subscriptions/{s['id']}", {"password": DEV_PASSWORD}, token=tok)
        subs = []
    if subs:
        print(f"{len(subs)} subscriptions already there (use --reset-subs to reseed)")
        return

    cats = {c["name"].split(" / ")[0]: c["id"] for c in call("GET", "/api/categories", token=tok)}
    pms = {p["name"].split(" / ")[0]: p["id"] for p in call("GET", "/api/payment-methods", token=tok)}
    call("PATCH", "/api/me", {"monthly_budget": 900}, token=tok)
    t = date.today()

    def d(days):
        return (t + timedelta(days=days)).isoformat()

    items = [
        dict(name="搬瓦工 CN2 GIA", plan="1C 1G 20G", amount=49.99, currency="USD", cycle="year", category="VPS", pm="PayPal",
             next=d(3), start=d(3 - 365), ipv4="203.0.113.10", vendor="搬瓦工", country="US", remind="7,3,1", notes="洛杉矶 DC6，三网回程 CN2 GIA"),
        dict(name="Vultr 东京", plan="2C 4G", amount=24, currency="USD", cycle="month", category="VPS", pm="信用卡",
             next=d(12), start=d(12 - 30 * 7), ipv4="198.51.100.7", ipv6="2001:db8::7", vendor="Vultr", country="JP"),
        dict(name="Hetzner CX22", amount=4.59, currency="EUR", cycle="month", category="VPS", pm="信用卡", next=d(-2), start=d(-2 - 30 * 4), vendor="Hetzner", country="DE",
             auto_renew=False, notes="需要手动续费，账户余额扣款"),
        dict(name="RackNerd 年付", plan="2.5G 特价款", amount=18.66, currency="USD", cycle="year", category="VPS", pm="支付宝", next=d(146), start=d(146 - 365), vendor="RackNerd", country="US"),
        dict(name="甲骨文 ARM", amount=0, currency="USD", cycle="month", category="VPS", next=d(25), start=d(-200), vendor="Oracle Cloud", country="KR", notes="免费机，记得每月登录保活"),
        dict(name="Netflix 高级", amount=72, currency="HKD", cycle="month", category="流媒体", pm="信用卡", next=d(6), start=d(6 - 30 * 14), family=["自己", "老婆"]),
        dict(name="YouTube Premium", amount=13.99, currency="USD", cycle="month", category="流媒体", pm="Google Pay", next=d(19), start=d(19 - 30 * 20)),
        dict(name="ChatGPT Plus", amount=20, currency="USD", cycle="month", category="AI 服务", pm="信用卡", next=d(1), start=d(1 - 30 * 9)),
        dict(name="ChatGPT Team 母号 A", plan="Team 5 席", amount=150, currency="USD", cycle="month", category="AI 服务", pm="信用卡",
             next=d(8), start=d(8 - 30 * 6), subscribed=d(8 - 30 * 6), members=[
                 dict(name="老张", contact="微信 zhang_88", amount=200, cycle="month", due=d(-3)),
                 dict(name="小美", amount=200, cycle="month", due=d(2)),
                 dict(name="阿杰", amount=580, cycle="month", count=3, due=d(40)),
             ]),
        dict(name="ChatGPT Team 母号 B", plan="Team 3 席", amount=90, currency="USD", cycle="month", category="AI 服务", pm="信用卡",
             next=d(21), start=d(21 - 30 * 2), subscribed=d(21 - 30 * 2), members=[
                 dict(name="Kevin", amount=210, cycle="month", due=d(21)),
                 dict(name="王同学", amount=210, cycle="month", due=d(0)),
             ]),
        dict(name="Google AI Ultra 母号", plan="家庭组 5 人", amount=1800, currency="CNY", cycle="month", category="AI 服务", pm="信用卡",
             next=d(17), start=d(17 - 30 * 3), subscribed=d(17 - 30 * 3), members=[
                 dict(name="二狗", amount=450, cycle="month", due=d(17)),
                 dict(name="阿强", amount=450, cycle="month", due=d(-9)),
                 dict(name="小林", amount=1300, cycle="month", count=3, due=d(70)),
                 dict(name="正在下车的", amount=450, cycle="month", due=d(5), active=False),
             ]),
        dict(name="Claude Pro", amount=20, currency="USD", cycle="month", category="AI 服务", pm="信用卡", next=d(15), start=d(15 - 30 * 5)),
        dict(name="Spotify 家庭", amount=15, currency="CNY", cycle="month", category="音乐", pm="微信支付", next=d(28), start=d(28 - 30 * 30)),
        dict(name="iCloud+ 200G", amount=21, currency="CNY", cycle="month", category="云存储", pm="Apple Pay", next=d(9), start=d(9 - 30 * 26)),
        dict(name="example.com 域名", amount=10.44, currency="USD", cycle="year", category="域名", pm="信用卡", next=d(-6), start=d(-6 - 365)),
        dict(name="联通保号卡", plan="8 元月租", amount=8, currency="CNY", cycle="month", category="电信运营商", pm="支付宝", next=d(4), start=d(4 - 30 * 40), remind="3,1"),
        dict(name="京东 PLUS", amount=99, currency="CNY", cycle="year", category="会员", pm="微信支付", next=d(210), start=d(210 - 365)),
        dict(name="1Password 家庭", amount=59.88, currency="USD", cycle="year", category="软件", pm="信用卡", next=d(64), start=d(64 - 365), is_active=False,
             notes="已改用 Bitwarden，暂时停用"),
        dict(name="JetBrains 全家桶", amount=289, currency="USD", cycle="year", category="软件", pm="信用卡", next=d(40), start=d(40 - 365),
             trial_end=None, cancel_by=d(33)),
        dict(name="Typora 买断", amount=89, currency="CNY", billing_type="one_time", category="软件", pm="支付宝", start=d(-500)),
    ]
    for it in items:
        body = {
            "name": it["name"], "plan": it.get("plan"), "amount": it["amount"], "currency": it["currency"],
            "billing_type": it.get("billing_type", "recurring"), "cycle": it.get("cycle", "month"), "cycle_count": 1,
            "start_date": it.get("start"), "next_renewal_date": it.get("next"),
            "category_id": cats.get(it.get("category")), "payment_method_id": pms.get(it.get("pm")),
            "auto_renew": it.get("auto_renew", True), "is_active": it.get("is_active", True),
            "remind_days_before": it.get("remind", "7,3,1"), "notes": it.get("notes"),
            "ipv4": it.get("ipv4"), "ipv6": it.get("ipv6"), "family_members": it.get("family"),
            "cancel_by": it.get("cancel_by"), "trial_end": it.get("trial_end"),
            "vendor": it.get("vendor"), "country": it.get("country"), "subscribed_on": it.get("subscribed"),
        }
        created = call("POST", "/api/subscriptions", body, token=tok)
        for m in it.get("members", []):
            member = call("POST", f"/api/subscriptions/{created['id']}/members", {
                "name": m["name"], "contact": m.get("contact"), "amount": m["amount"], "currency": "CNY",
                "cycle": m["cycle"], "cycle_count": m.get("count", 1), "next_due_date": m["due"],
                "is_active": m.get("active", True),
            }, token=tok)
            if m["due"] > t.isoformat():  # 已经交过的，补一条收款记录方便看效果
                call("POST", f"/api/members/{member['id']}/pay", {"mode": "due", "paid_on": d(-20)}, token=tok)
                call("PUT", f"/api/members/{member['id']}", {"next_due_date": m["due"]}, token=tok)
    print(f"seeded {len(items)} subscriptions for user '{DEV_USER}'")


if __name__ == "__main__":
    main()
