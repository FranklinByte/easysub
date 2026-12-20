"""车友（合租成员）与收款记录。本 fork 新增。

一个订阅（母号）可以有多个车友，每个车友有自己的金额、周期和下次缴费日。
「已收款」会记一笔收款记录，并把下次缴费日顺延一个周期；撤销最后一笔可以还原。
"""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import activity
from app.billing import add_cycle, initial_anchor
from app.database import get_db
from app.deps import get_current_user
from app.models import SharePayment, ShareMember, Subscription, User
from app.schemas import (
    SharePayIn,
    SharePaymentOut,
    ShareMemberIn,
    ShareMemberOut,
    ShareMemberUpdate,
)
from app.services import exchange

router = APIRouter(prefix="/api", tags=["shares"])

CYCLES = {"day", "week", "month", "year"}


def _own_sub(db: Session, user: User, sub_id: int) -> Subscription:
    sub = db.get(Subscription, sub_id)
    if not sub or sub.user_id != user.id:
        raise HTTPException(404, "订阅不存在")
    return sub


def _own_member(db: Session, user: User, member_id: int) -> ShareMember:
    m = db.get(ShareMember, member_id)
    if not m or m.user_id != user.id:
        raise HTTPException(404, "车友不存在")
    return m


def _check_cycle(cycle: str | None) -> None:
    if cycle is not None and cycle not in CYCLES:
        raise HTTPException(422, "周期只能是 day / week / month / year")


def _check_days(raw: str | None) -> None:
    if raw is None:
        return
    for part in raw.split(","):
        part = part.strip()
        if part and (not part.isdigit() or int(part) > 365):
            raise HTTPException(422, "提醒天数只能是 0–365 的整数，用逗号分隔")


def member_out(db: Session, user: User, m: ShareMember) -> ShareMemberOut:
    base = user.base_currency
    out = ShareMemberOut.model_validate(m)
    out.amount_in_base = round(exchange.convert(db, m.amount, m.currency, base), 2)
    out.payment_count = len(m.payments)
    out.total_paid_in_base = round(sum(exchange.convert(db, p.amount, p.currency, base) for p in m.payments), 2)
    out.last_paid_on = max((p.paid_on for p in m.payments), default=None)
    return out


@router.get("/members", response_model=list[ShareMemberOut])
def list_members(
    subscription_id: int | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(ShareMember).where(ShareMember.user_id == user.id)
    if subscription_id is not None:
        stmt = stmt.where(ShareMember.subscription_id == subscription_id)
    stmt = stmt.order_by(ShareMember.subscription_id, ShareMember.sort, ShareMember.id)
    return [member_out(db, user, m) for m in db.scalars(stmt).all()]


@router.post("/subscriptions/{sub_id}/members", response_model=ShareMemberOut)
def create_member(
    sub_id: int,
    payload: ShareMemberIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sub = _own_sub(db, user, sub_id)
    _check_cycle(payload.cycle)
    _check_days(payload.remind_days_before)
    data = payload.model_dump()
    data["name"] = data["name"].strip()
    data["currency"] = (data.get("currency") or sub.currency or user.base_currency).strip().upper()
    if data.get("vacant"):
        data["next_due_date"] = None  # 空位没有缴费日，有人上车时再填
    elif data.get("next_due_date") is None:
        data["next_due_date"] = sub.next_renewal_date
    due = data["next_due_date"]
    data["billing_anchor_day"] = initial_anchor(data["cycle"], due, due) if due else None
    m = ShareMember(**data, user_id=user.id, subscription_id=sub.id)
    db.add(m)
    db.commit()
    db.refresh(m)
    activity.log("share.member.create", f"「{sub.name}」新增车友「{m.name}」", user=user)
    return member_out(db, user, m)


@router.put("/members/{member_id}", response_model=ShareMemberOut)
def update_member(
    member_id: int,
    payload: ShareMemberUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    m = _own_member(db, user, member_id)
    changes = payload.model_dump(exclude_unset=True)
    _check_cycle(changes.get("cycle"))
    _check_days(changes.get("remind_days_before"))
    if "name" in changes and changes["name"] is not None:
        changes["name"] = changes["name"].strip()
    if "currency" in changes:
        changes["currency"] = (changes["currency"] or m.currency).strip().upper()
    for k, v in changes.items():
        if k in ("name", "amount", "cycle", "cycle_count", "remind_days_before", "is_active", "vacant", "sort") and v is None:
            continue  # 这些列不允许为空，传 null 视为不改
        setattr(m, k, v)
    if m.vacant:
        m.next_due_date = None  # 变回空位：不再有缴费日
    if "next_due_date" in changes or "cycle" in changes:
        m.billing_anchor_day = initial_anchor(m.cycle, m.next_due_date, m.next_due_date) if m.next_due_date else None
    db.commit()
    db.refresh(m)
    return member_out(db, user, m)


@router.delete("/members/{member_id}")
def delete_member(member_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    m = _own_member(db, user, member_id)
    name, sub_name = m.name, m.subscription.name
    db.delete(m)
    db.commit()
    activity.log("share.member.delete", f"「{sub_name}」删除车友「{name}」及其收款记录", user=user, level="warn")
    return {"ok": True}


@router.post("/members/{member_id}/pay", response_model=ShareMemberOut)
def pay_member(
    member_id: int,
    payload: SharePayIn | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    m = _own_member(db, user, member_id)
    if m.vacant:
        raise HTTPException(400, "这是空位，还没人上车，先把车友信息填上")
    payload = payload or SharePayIn()
    if payload.mode not in ("due", "today"):
        raise HTTPException(422, "mode 只能是 due 或 today")
    today = date.today()
    prev = m.next_due_date
    if payload.mode == "today" or prev is None:
        m.billing_anchor_day = initial_anchor(m.cycle, today, today)
        new = add_cycle(today, m.cycle, m.cycle_count, m.billing_anchor_day)
    else:
        new = add_cycle(prev, m.cycle, m.cycle_count, m.billing_anchor_day)
    m.next_due_date = new
    amount = m.amount if payload.amount is None else payload.amount
    db.add(SharePayment(
        user_id=user.id, member_id=m.id, amount=amount, currency=m.currency,
        paid_on=payload.paid_on or today, prev_due_date=prev, new_due_date=new,
        note=(payload.note or None),
    ))
    db.commit()
    db.refresh(m)
    activity.log("share.pay", f"收到「{m.subscription.name}」车友「{m.name}」{amount:g} {m.currency}，下次 {new}", user=user)
    return member_out(db, user, m)


@router.get("/members/{member_id}/payments", response_model=list[SharePaymentOut])
def list_payments(member_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    m = _own_member(db, user, member_id)
    return sorted(m.payments, key=lambda p: (p.paid_on, p.id), reverse=True)


@router.delete("/payments/{payment_id}", response_model=ShareMemberOut)
def delete_payment(payment_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """删除一笔收款记录。若它是该车友最近的一笔、且下次缴费日还没被改过，就把下次缴费日还原。"""
    p = db.get(SharePayment, payment_id)
    if not p or p.user_id != user.id:
        raise HTTPException(404, "收款记录不存在")
    m = p.member
    latest = max(m.payments, key=lambda x: x.id)
    if latest.id == p.id and m.next_due_date == p.new_due_date and p.prev_due_date is not None:
        m.next_due_date = p.prev_due_date
        m.billing_anchor_day = initial_anchor(m.cycle, m.next_due_date, m.next_due_date)
    db.delete(p)
    db.commit()
    db.refresh(m)
    activity.log("share.pay.undo", f"撤销「{m.subscription.name}」车友「{m.name}」的一笔收款", user=user, level="warn")
    return member_out(db, user, m)
