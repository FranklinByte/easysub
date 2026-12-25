import csv
import io
from datetime import date, timedelta

from fastapi import APIRouter, Depends
from fastapi.responses import PlainTextResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models import Bundle, KeepLog, RenewalLog, ShareMember, SharePayment, Subscription, User
from app.routers.dashboard import carpool_income, monthly_in_base
from app.schemas import SubscriptionOut
from app.services import exchange
from app.services.relations import Relations, category_names

router = APIRouter(prefix="/api/reports", tags=["reports"])


def _monthly_cost(db, sub, base):
    amt = exchange.convert(db, sub.amount, sub.currency, base)
    n = max(1, sub.cycle_count)
    factor = {"day": 30 / n, "week": 52 / 12 / n, "month": 1 / n, "year": 1 / 12 / n}
    return amt * factor.get(sub.cycle, 1)


@router.get("/insights")
def insights(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """支出洞察：按分类的月度支出占比。"""
    base = user.base_currency
    subs = db.scalars(
        select(Subscription).where(
            Subscription.user_id == user.id,
            Subscription.is_active.is_(True),
            Subscription.billing_type == "recurring",
        )
    ).all()
    cats = category_names(db, user.id)
    by_cat: dict[str, float] = {}
    for s in subs:
        name = cats.get(s.category_id, "未分类 / Uncategorized")
        by_cat[name] = by_cat.get(name, 0.0) + _monthly_cost(db, s, base)
    total = sum(by_cat.values())
    breakdown = sorted(
        (
            {"category": k, "monthly": round(v, 2), "percent": round(v / total * 100, 1) if total else 0}
            for k, v in by_cat.items()
        ),
        key=lambda x: x["monthly"],
        reverse=True,
    )
    return {"base_currency": base, "monthly_total": round(total, 2), "breakdown": breakdown}


@router.get("/export.csv")
def export_report_csv(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """导出报表 CSV：每个订阅的折算月度/年度成本（基准货币）+ 分类/状态。"""
    base = user.base_currency
    subs = db.scalars(select(Subscription).where(Subscription.user_id == user.id)).all()
    cats = category_names(db, user.id)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["name", "category", "billing_type", "amount", "currency",
                f"monthly_{base}", f"yearly_{base}", "next_renewal_date", "active"])
    for s in subs:
        monthly = _monthly_cost(db, s, base) if s.billing_type == "recurring" else 0.0
        w.writerow([
            s.name, cats.get(s.category_id, ""), s.billing_type, s.amount, s.currency,
            round(monthly, 2), round(monthly * 12, 2),
            s.next_renewal_date.isoformat() if s.next_renewal_date else "",
            "1" if s.is_active else "0",
        ])
    return PlainTextResponse("﻿" + buf.getvalue(), media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": "attachment; filename=easysub-report.csv"})


@router.get("/ranking", response_model=list[SubscriptionOut])
def ranking(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """支出排行：按月度成本从高到低。"""
    base = user.base_currency
    subs = db.scalars(
        select(Subscription).where(
            Subscription.user_id == user.id,
            Subscription.is_active.is_(True),
            Subscription.billing_type == "recurring",
        )
    ).all()
    ranked = sorted(subs, key=lambda s: _monthly_cost(db, s, base), reverse=True)
    out = []
    relations = Relations(db, user)
    for s in ranked:
        o = relations.subscription_out(s)
        o.amount_in_base = round(_monthly_cost(db, s, base), 2)  # 此处复用为「月成本」
        out.append(o)
    return out


@router.get("/one-time", response_model=list[SubscriptionOut])
def one_time(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """永久购买 / 一次性买断清单。"""
    base = user.base_currency
    subs = db.scalars(
        select(Subscription).where(
            Subscription.user_id == user.id, Subscription.billing_type == "one_time"
        )
    ).all()
    out = []
    relations = Relations(db, user)
    for s in subs:
        o = relations.subscription_out(s)
        o.amount_in_base = round(exchange.convert(db, s.amount, s.currency, base), 2)
        out.append(o)
    return out


@router.get("/upcoming", response_model=list[SubscriptionOut])
def upcoming(
    days: int = 30, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """即将续费（未来 N 天）。"""
    base = user.base_currency
    today = date.today()
    horizon = today + timedelta(days=days)
    subs = db.scalars(
        select(Subscription).where(
            Subscription.user_id == user.id,
            Subscription.is_active.is_(True),
            Subscription.billing_type == "recurring",
            Subscription.next_renewal_date.is_not(None),
        )
    ).all()
    items = sorted(
        [s for s in subs if today <= s.next_renewal_date <= horizon],
        key=lambda s: s.next_renewal_date,
    )
    out = []
    relations = Relations(db, user)
    for s in items:
        o = relations.subscription_out(s)
        o.amount_in_base = round(exchange.convert(db, s.amount, s.currency, base), 2)
        out.append(o)
    return out


@router.get("/expired", response_model=list[SubscriptionOut])
def expired(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """已过期：周期订阅且下次续费日已早于今天。"""
    base = user.base_currency
    today = date.today()
    subs = db.scalars(
        select(Subscription).where(
            Subscription.user_id == user.id,
            Subscription.billing_type == "recurring",
            Subscription.next_renewal_date.is_not(None),
        )
    ).all()
    items = sorted(
        [s for s in subs if s.next_renewal_date < today],
        key=lambda s: s.next_renewal_date,
        reverse=True,
    )
    out = []
    relations = Relations(db, user)
    for s in items:
        o = relations.subscription_out(s)
        o.amount_in_base = round(exchange.convert(db, s.amount, s.currency, base), 2)
        out.append(o)
    return out


@router.get("/recent-payments")
def recent_payments(
    limit: int = 20, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """近期付款：续费记录、保号记录和一次性买断合并按日期倒序；没有记录的旧续费用 last_renewed_at 补一条。"""
    base = user.base_currency
    subs = db.scalars(
        select(Subscription).where(Subscription.user_id == user.id)
    ).all()
    cats = category_names(db, user.id)
    rows = []
    for s in subs:
        paid = [(r.paid_on, r.amount, r.currency, r.source, exchange.recorded(db, r, base)) for r in s.renewals] \
            + [(k.done_on, k.amount, k.currency, "keep", exchange.recorded(db, k, base)) for k in s.keep_logs]
        if not paid:
            fallback = s.last_renewed_at or (s.start_date if s.billing_type == "one_time" else None)
            paid = [(fallback, s.amount, s.currency, "manual", exchange.convert(db, s.amount, s.currency, base))] if fallback else []
        rows += [
            {
                "id": s.id,
                "name": s.name,
                "plan": s.plan,
                "remark": s.remark,
                "icon": s.icon,
                "category": cats.get(s.category_id),
                "date": paid_on,
                "amount": round(amount, 2),
                "currency": currency,
                "amount_in_base": round(in_base, 2),
                "billing_type": s.billing_type,
                "source": source,
            }
            for paid_on, amount, currency, source, in_base in paid
        ]
    rows.sort(key=lambda r: r["date"], reverse=True)
    return {"base_currency": base, "items": rows[:limit]}


@router.get("/category-detail")
def category_detail(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """分类明细：循环订阅（月成本）与永久购买（总额）按分类汇总。"""
    base = user.base_currency
    subs = db.scalars(
        select(Subscription).where(
            Subscription.user_id == user.id, Subscription.is_active.is_(True)
        )
    ).all()
    cats = category_names(db, user.id)

    def cat_name(s):
        return cats.get(s.category_id, "未分类 / Uncategorized")

    recurring_map: dict[str, dict] = {}
    onetime_map: dict[str, dict] = {}
    for s in subs:
        name = cat_name(s)
        if s.billing_type == "recurring":
            d = recurring_map.setdefault(name, {"category": name, "count": 0, "monthly": 0.0})
            d["count"] += 1
            d["monthly"] += _monthly_cost(db, s, base)
        elif s.billing_type == "one_time":  # 只收款的项目不是买断
            amt = exchange.convert(db, s.amount, s.currency, base)
            d = onetime_map.setdefault(name, {"category": name, "count": 0, "total": 0.0})
            d["count"] += 1
            d["total"] += amt

    recurring = sorted(
        ({**v, "monthly": round(v["monthly"], 2)} for v in recurring_map.values()),
        key=lambda x: x["monthly"],
        reverse=True,
    )
    one_time = sorted(
        ({**v, "total": round(v["total"], 2)} for v in onetime_map.values()),
        key=lambda x: x["total"],
        reverse=True,
    )
    return {
        "base_currency": base,
        "recurring": recurring,
        "one_time": one_time,
        "recurring_monthly_total": round(sum(r["monthly"] for r in recurring), 2),
        "one_time_total": round(sum(o["total"] for o in one_time), 2),
    }


@router.get("/cashflow")
def cashflow(months: int = 6, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """收支（本 fork）：现在每月付多少、收多少；以及最近几个月实际付出去和收回来的钱（按记录，不是推算）。"""
    base = user.base_currency
    months = min(24, max(1, months))
    today = date.today()
    keys = []
    y, m = today.year, today.month
    for _ in range(months):
        keys.append(f"{y}-{m:02d}")
        y, m = (y - 1, 12) if m == 1 else (y, m - 1)
    rows = {k: {"month": k, "paid": 0.0, "received": 0.0} for k in reversed(keys)}

    def add(day, amount_in_base, field):
        row = rows.get(f"{day:%Y-%m}")
        if row:
            row[field] += amount_in_base

    for r in db.scalars(select(RenewalLog).where(RenewalLog.user_id == user.id)):
        add(r.paid_on, exchange.recorded(db, r, base), "paid")
    for k in db.scalars(select(KeepLog).where(KeepLog.user_id == user.id)):
        add(k.done_on, exchange.recorded(db, k, base), "paid")
    for s in db.scalars(select(Subscription).where(Subscription.user_id == user.id, Subscription.billing_type == "one_time")):
        add(s.start_date, exchange.convert(db, s.amount, s.currency, base), "paid")
    for p in db.scalars(select(SharePayment).join(ShareMember).where(SharePayment.user_id == user.id)):
        add(p.paid_on, exchange.recorded(db, p, base), "received")

    active = db.scalars(select(Subscription).where(Subscription.user_id == user.id, Subscription.is_active.is_(True))).all()
    cost = sum(monthly_in_base(db, s, base) for s in active if s.billing_type == "recurring")
    income = carpool_income(db, active, base)
    return {
        "base_currency": base,
        "monthly_cost": round(cost, 2), "monthly_income": round(income, 2), "monthly_net": round(income - cost, 2),
        "months": [{**r, "paid": round(r["paid"], 2), "received": round(r["received"], 2),
                    "net": round(r["received"] - r["paid"], 2)} for r in rows.values()],
    }


@router.get("/projects")
def projects(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """各项目每月盈亏（本 fork）：同一个组合的订阅合成一个项目，没进组合的各算一个。

    有车友的列在 projects；没有车友的不算项目，合在 own 里。合计和 /cashflow 的 monthly_* 一致。
    """
    base = user.base_currency
    bundles = {b.id: b.name for b in db.scalars(select(Bundle).where(Bundle.user_id == user.id))}
    groups: dict[str, dict] = {}
    for s in db.scalars(
        select(Subscription).where(Subscription.user_id == user.id, Subscription.is_active.is_(True)).order_by(Subscription.id)
    ):
        bundled = s.bundle_id in bundles
        g = groups.setdefault(f"b{s.bundle_id}" if bundled else f"s{s.id}", {
            "name": bundles[s.bundle_id] if bundled else s.name, "icon": None, "sub_id": None, "members": 0,
            "cost": 0.0, "income": 0.0, "costs": [],
        })
        riders = sum(1 for m in s.members if m.is_active and not m.vacant)
        if riders and g["sub_id"] is None:  # 图标和点进去的车队，用第一个有车友的订阅
            g["sub_id"], g["icon"] = s.id, s.icon
        g["members"] += riders
        g["income"] += carpool_income(db, [s], base)
        cost = monthly_in_base(db, s, base) if s.billing_type == "recurring" else 0.0
        g["cost"] += cost
        if cost > 0:
            g["costs"].append({"id": s.id, "name": s.name, "monthly": cost})

    def costs(rows):
        return [{**r, "monthly": round(r["monthly"], 2)} for r in sorted(rows, key=lambda r: -r["monthly"])]

    def totals(rows):
        cost, income = sum(g["cost"] for g in rows), sum(g["income"] for g in rows)
        return {"cost": round(cost, 2), "income": round(income, 2), "net": round(income - cost, 2)}

    shared = sorted((g for g in groups.values() if g["members"]), key=lambda g: g["cost"] - g["income"])
    own = [g for g in groups.values() if not g["members"]]
    return {
        "base_currency": base,
        "projects": [{"key": f"s{g['sub_id']}", "name": g["name"], "icon": g["icon"], "sub_id": g["sub_id"], "members": g["members"],
                      "costs": costs(g["costs"]), **totals([g])} for g in shared],
        "own": {**totals(own), "costs": costs([c for g in own for c in g["costs"]])},
        "total": totals(list(groups.values())),
    }
