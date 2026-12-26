"""保号卡的保号记录。本 fork 新增。

保号卡就是一条订阅（keep_action 有值）：截止日 = next_renewal_date，每次保号延长 = cycle × cycle_count，
每次费用 = amount。「已保号」会记一条保号记录并把截止日顺延；撤销最近一条可以还原。
"""
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import activity
from app.billing import add_cycle, initial_anchor
from app.database import get_db
from app.deps import get_current_user
from app.models import KeepLog, Subscription, User
from app.schemas import KeepIn, KeepLogOut

router = APIRouter(prefix="/api", tags=["keeps"])

ACTION_CN = {"topup": "充值", "sms": "发短信", "call": "打电话", "data": "用流量", "spend": "消费", "other": "保号"}


def _own_sub(db: Session, user: User, sub_id: int) -> Subscription:
    sub = db.get(Subscription, sub_id)
    if not sub or sub.user_id != user.id:
        raise HTTPException(404, "订阅不存在")
    return sub


def _iso(d):
    return d.isoformat() if d else None


def apply_keep(db: Session, sub: Subscription, user: User, *, done_on: date | None = None, mode: str | None = None,
               amount: float | None = None, balance: float | None = None, note: str | None = None) -> KeepLog:
    """把截止日顺延一个周期，并记一条保号记录（不提交事务）。

    mode=today：从操作当天起算（多数保号卡）；mode=due：从原截止日顺延。
    """
    today = date.today()
    done_on = done_on or today
    mode = mode or sub.keep_from or "today"
    prev = sub.next_renewal_date
    undo = {
        "billing_anchor_day": sub.billing_anchor_day,
        "start_date": _iso(sub.start_date),
        "last_renewed_at": _iso(sub.last_renewed_at),
        "balance": sub.balance,
        "balance_on": _iso(sub.balance_on),
    }
    if mode == "due" and prev is not None:
        new = add_cycle(prev, sub.cycle, sub.cycle_count, sub.billing_anchor_day)
    else:
        sub.start_date = done_on
        sub.billing_anchor_day = initial_anchor(sub.cycle, done_on, done_on)
        new = add_cycle(done_on, sub.cycle, sub.cycle_count, sub.billing_anchor_day)
    sub.next_renewal_date = new
    sub.last_renewed_at = max(done_on, sub.last_renewed_at) if sub.last_renewed_at else done_on
    if balance is not None:
        sub.balance = balance
        sub.balance_on = done_on
    log = KeepLog(
        user_id=user.id, subscription_id=sub.id, done_on=done_on, action=sub.keep_action,
        amount=sub.amount if amount is None else amount, currency=sub.currency,
        prev_due=prev, new_due=new, balance=balance, note=(note or None), undo=undo,
    )
    db.add(log)
    return log


@router.post("/subscriptions/{sub_id}/keep", response_model=KeepLogOut)
def keep_sub(sub_id: int, payload: KeepIn | None = None, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """已保号：截止日顺延一个周期，记一条保号记录。"""
    sub = _own_sub(db, user, sub_id)
    if sub.billing_type != "recurring":
        raise HTTPException(400, "一次性买断项目无需保号")
    if sub.keep_action == "none":
        raise HTTPException(400, "这张卡永久有效，不用保号")
    payload = payload or KeepIn()
    if payload.done_on and payload.done_on > date.today() + timedelta(days=1):
        raise HTTPException(422, "保号日期不能晚于今天")
    prev = sub.next_renewal_date
    log = apply_keep(db, sub, user, done_on=payload.done_on, mode=payload.mode, amount=payload.amount,
                     balance=payload.balance, note=payload.note)
    db.commit()
    db.refresh(log)
    verb = ACTION_CN.get(sub.keep_action or "", "保号")
    activity.log("subscription.keep", f"保号「{sub.name}」（{verb}），截止日 {prev or '未设置'} → {log.new_due}", user=user)
    return log


@router.get("/subscriptions/{sub_id}/keep-logs", response_model=list[KeepLogOut])
def list_keep_logs(sub_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    sub = _own_sub(db, user, sub_id)
    return sorted(sub.keep_logs, key=lambda x: (x.done_on, x.id), reverse=True)


def _restore_date(value):
    if value in (None, ""):
        return None
    return date.fromisoformat(str(value)[:10])


@router.delete("/keep-logs/{log_id}")
def delete_keep_log(log_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """删除一条保号记录。若它是这张卡最近的一条、且截止日还没被改过，就把截止日等改回保号前。"""
    log = db.get(KeepLog, log_id)
    if not log or log.user_id != user.id:
        raise HTTPException(404, "保号记录不存在")
    sub = log.subscription
    latest = db.scalar(select(KeepLog).where(KeepLog.subscription_id == sub.id).order_by(KeepLog.id.desc()).limit(1))
    restored = auto_off = False
    if latest and latest.id == log.id and sub.next_renewal_date == log.new_due and log.prev_due is not None:
        sub.next_renewal_date = log.prev_due
        u = log.undo if isinstance(log.undo, dict) else {}
        try:
            if "billing_anchor_day" in u:
                a = u["billing_anchor_day"]
                sub.billing_anchor_day = a if isinstance(a, int) and not isinstance(a, bool) and 1 <= a <= 31 else None
            start = _restore_date(u.get("start_date"))
            if start:
                sub.start_date = start
            if "last_renewed_at" in u:
                sub.last_renewed_at = _restore_date(u["last_renewed_at"])
            if log.balance is not None and "balance" in u:
                b = u["balance"]
                sub.balance = float(b) if isinstance(b, (int, float)) and not isinstance(b, bool) else None
                sub.balance_on = _restore_date(u.get("balance_on"))
        except (TypeError, ValueError):
            pass  # 旧数据或手改过的备份：截止日已还原，其余字段保持现状
        restored = True
        auto_off = sub.auto_renew
        sub.auto_renew = False  # 不关掉的话，下一次检查又会自动顺延
    db.delete(log)
    db.commit()
    activity.log("subscription.keep.undo", f"删除「{sub.name}」的一条保号记录" + ("，截止日已还原" if restored else ""),
                 user=user, level="warn")
    return {"restored": restored, "next_renewal_date": _iso(sub.next_renewal_date), "auto_renew_off": auto_off}
