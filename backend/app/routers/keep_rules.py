"""各家运营商的保号规则。本 fork 新增。

规则按「国家 + 运营商」存一条，前端据此对应到保号卡；没有这家的卡也可以先记着。
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import activity
from app.database import get_db
from app.deps import get_current_user
from app.models import KeepRule, User
from app.schemas import KeepRuleIn, KeepRuleOut

router = APIRouter(prefix="/api/keep-rules", tags=["keep-rules"])


def rule_key(country: str | None, vendor: str | None) -> tuple[str, str]:
    """对应规则和卡用的键，不分大小写和空格；和前端 pages/sims/model.ts 的 ruleKey 一致。"""
    return tuple("".join((v or "").split()).casefold() for v in (country, vendor))


def _own_rule(db: Session, user: User, rule_id: int) -> KeepRule:
    rule = db.get(KeepRule, rule_id)
    if not rule or rule.user_id != user.id:
        raise HTTPException(404, "规则不存在")
    return rule


def _refuse_duplicate(db: Session, user: User, payload: KeepRuleIn, own_id: int | None = None):
    key = rule_key(payload.country, payload.vendor)
    for r in db.scalars(select(KeepRule).where(KeepRule.user_id == user.id)):
        if r.id != own_id and rule_key(r.country, r.vendor) == key:
            raise HTTPException(409, f"「{r.vendor}」的规则已经有了，直接改那一条")


@router.get("", response_model=list[KeepRuleOut])
def list_rules(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(select(KeepRule).where(KeepRule.user_id == user.id).order_by(KeepRule.country, KeepRule.vendor)).all()


@router.post("", response_model=KeepRuleOut)
def create_rule(payload: KeepRuleIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _refuse_duplicate(db, user, payload)
    rule = KeepRule(user_id=user.id, **payload.model_dump())
    db.add(rule)
    db.commit()
    db.refresh(rule)
    activity.log("keep_rule.create", f"记下「{rule.vendor}」的保号规则", user=user)
    return rule


@router.put("/{rule_id}", response_model=KeepRuleOut)
def update_rule(rule_id: int, payload: KeepRuleIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rule = _own_rule(db, user, rule_id)
    _refuse_duplicate(db, user, payload, own_id=rule.id)
    for k, v in payload.model_dump().items():
        setattr(rule, k, v)
    db.commit()
    db.refresh(rule)
    activity.log("keep_rule.update", f"修改「{rule.vendor}」的保号规则", user=user)
    return rule


@router.delete("/{rule_id}")
def delete_rule(rule_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rule = _own_rule(db, user, rule_id)
    vendor = rule.vendor
    db.delete(rule)
    db.commit()
    activity.log("keep_rule.delete", f"删除「{vendor}」的保号规则", user=user, level="warn")
    return {"ok": True}
