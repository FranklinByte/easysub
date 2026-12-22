"""续费记录（本 fork）。

手动点「续费」、或自动扣款的订阅到期顺延，都会留一条 RenewalLog；撤销最近一条会把续费日改回去。
保号卡走 keeps.py 的保号记录，不在这里。
"""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import activity
from app.billing import add_cycle, initial_anchor
from app.database import get_db
from app.deps import get_current_user
from app.models import RenewalLog, Subscription, User
from app.schemas import RenewalOut

router = APIRouter(prefix="/api", tags=["renewals"])


def _iso(d):
    return d.isoformat() if d else None


def apply_renewal(sub: Subscription, *, mode: str = "due", paid_on: date | None = None,
                  amount: float | None = None, note: str | None = None) -> RenewalLog:
    """顺延续费日并记一笔（不提交）。mode=due 从原续费日往后加；mode=today 从付款那天重新起算。"""
    paid_on = paid_on or date.today()
    prev = sub.next_renewal_date
    undo = {"billing_anchor_day": sub.billing_anchor_day, "start_date": _iso(sub.start_date), "last_renewed_at": _iso(sub.last_renewed_at)}
    if mode == "due" and prev:
        new = add_cycle(prev, sub.cycle, sub.cycle_count, sub.billing_anchor_day)
    else:
        sub.start_date = paid_on
        sub.billing_anchor_day = initial_anchor(sub.cycle, paid_on, paid_on)
        new = add_cycle(paid_on, sub.cycle, sub.cycle_count, sub.billing_anchor_day)
    sub.next_renewal_date, sub.last_renewed_at = new, paid_on
    log = RenewalLog(user_id=sub.user_id, paid_on=paid_on, amount=sub.amount if amount is None else amount, currency=sub.currency,
                     prev_due=prev, new_due=new, source="manual", note=note or None, undo=undo)
    sub.renewals.append(log)
    return log


@router.get("/subscriptions/{sub_id}/renewals", response_model=list[RenewalOut])
def list_renewals(sub_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    sub = db.get(Subscription, sub_id)
    if not sub or sub.user_id != user.id:
        raise HTTPException(404, "订阅不存在")
    return sorted(sub.renewals, key=lambda r: (r.paid_on, r.id), reverse=True)


@router.delete("/renewals/{log_id}")
def delete_renewal(log_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """删除一条续费记录。是最近一条、且续费日没再改过时，把续费日改回去。"""
    log = db.get(RenewalLog, log_id)
    if not log or log.user_id != user.id:
        raise HTTPException(404, "续费记录不存在")
    sub = log.subscription
    restored = max(r.id for r in sub.renewals) == log.id and sub.next_renewal_date == log.new_due and log.prev_due is not None
    if restored:
        u = log.undo if isinstance(log.undo, dict) else {}
        sub.next_renewal_date = log.prev_due
        # 自动顺延撤销后要停掉自动扣款，不然几分钟后又会顺延回去
        if log.source == "auto":
            sub.auto_renew = False
        try:
            anchor = u.get("billing_anchor_day")
            if "billing_anchor_day" in u and (anchor is None or (type(anchor) is int and 1 <= anchor <= 31)):
                sub.billing_anchor_day = anchor
            if u.get("start_date"):
                sub.start_date = date.fromisoformat(u["start_date"])
            if "last_renewed_at" in u:
                sub.last_renewed_at = date.fromisoformat(u["last_renewed_at"]) if u["last_renewed_at"] else None
        except (TypeError, ValueError):
            pass  # 手改过的备份：续费日已还原，其余保持现状
    source = log.source
    db.delete(log)
    db.commit()
    activity.log("subscription.renew.undo", f"删除「{sub.name}」的一条续费记录" + ("，续费日已还原" if restored else ""), user=user, level="warn")
    return {"restored": restored, "next_renewal_date": _iso(sub.next_renewal_date), "auto_renew_off": restored and source == "auto"}
