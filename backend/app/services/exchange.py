"""汇率服务：从第三方拉取并缓存，提供换算。

默认使用 open.er-api.com（免费免 key）：
    GET https://open.er-api.com/v6/latest/USD
返回 { "rates": { "CNY": 7.2, "EUR": 0.93, ... } }
"""
import time
from datetime import datetime, timedelta

import httpx
from sqlalchemy import event, select, update
from sqlalchemy.orm import Session

from app.config import settings
from app.models import ExchangeRate, KeepLog, RenewalLog, SharePayment, User


def fetch_rates(base: str | None = None) -> tuple[dict[str, float], datetime]:
    """返回 (汇率, 这份汇率的发布时间 UTC)。接口没给发布时间就用现在。"""
    base = (base or settings.exchange_api_base or "USD").upper()
    url = f"{settings.exchange_api_url.rstrip('/')}/{base}"
    params = {}
    if settings.exchange_api_key:
        params["access_key"] = settings.exchange_api_key
    resp = httpx.get(url, params=params, timeout=20)
    resp.raise_for_status()
    data = resp.json()
    rates = data.get("rates") or data.get("conversion_rates") or {}
    if not rates:
        raise RuntimeError(f"汇率接口未返回 rates: {data}")
    now = datetime.utcnow()
    try:
        published = min(now, datetime(1970, 1, 1) + timedelta(seconds=int(data["time_last_update_unix"])))
    except (KeyError, TypeError, ValueError, OverflowError):
        published = now
    return {k.upper(): float(v) for k, v in rates.items()}, published


def refresh_rates(db: Session) -> int:
    """拉取最新汇率并写入数据库（以配置的 base 为基准）。返回更新条数。updated_at 记汇率的发布时间，不是拉取时间。"""
    base = (settings.exchange_api_base or "USD").upper()
    rates, published = fetch_rates(base)
    count = 0
    for quote, rate in rates.items():
        row = db.scalar(
            select(ExchangeRate).where(ExchangeRate.base == base, ExchangeRate.quote == quote)
        )
        if row:
            row.rate = rate
            row.updated_at = published
        else:
            db.add(ExchangeRate(base=base, quote=quote, rate=rate, updated_at=published))
        count += 1
    db.commit()
    return count


def rates_date(db: Session) -> datetime | None:
    """现有汇率的发布时间（UTC）。看基准货币自己那一行：它只由接口写入，不受手动添加的自定义货币影响。"""
    base = (settings.exchange_api_base or "USD").upper()
    return db.scalar(select(ExchangeRate.updated_at).where(ExchangeRate.base == base, ExchangeRate.quote == base))


def is_stale(db: Session, max_age_hours: float = 24.5) -> bool:
    """判断汇率是否需要刷新（无数据，或发布已超过 max_age_hours；接口每天发布一次）。"""
    newest = rates_date(db)
    if newest is None:
        return True
    return datetime.utcnow() - newest > timedelta(hours=max_age_hours)


_last_try = float("-inf")


def refresh_if_stale(db: Session, max_age_hours: float = 24.5) -> dict:
    """仅当汇率过期时才联网刷新，一小时最多试一次。返回 {refreshed: bool, updated: int}。"""
    global _last_try
    if not is_stale(db, max_age_hours) or time.monotonic() - _last_try < 3600:
        return {"refreshed": False, "updated": 0}
    _last_try = time.monotonic()
    try:
        count = refresh_rates(db)
        return {"refreshed": True, "updated": count}
    except Exception:  # noqa: BLE001
        # 联网失败时静默忽略，沿用已有汇率，避免影响页面加载
        return {"refreshed": False, "updated": 0}


def _rate_from_base(db: Session, base: str, quote: str) -> float | None:
    if base == quote:
        return 1.0
    row = db.scalar(
        select(ExchangeRate).where(ExchangeRate.base == base, ExchangeRate.quote == quote)
    )
    return row.rate if row else None


def convert(db: Session, amount: float, from_cur: str, to_cur: str) -> float:
    """换算金额；缺汇率时原样返回，避免报错。"""
    value = convert_known(db, amount, from_cur, to_cur)
    return amount if value is None else value


def convert_known(db: Session, amount: float, from_cur: str, to_cur: str) -> float | None:
    """换算金额，缺汇率时返回 None。汇率以系统基准货币(base)存储，通过基准货币中转。"""
    from_cur = from_cur.upper()
    to_cur = to_cur.upper()
    if from_cur == to_cur:
        return amount

    base = (settings.exchange_api_base or "USD").upper()
    # base -> from_cur 与 base -> to_cur
    r_from = _rate_from_base(db, base, from_cur)
    r_to = _rate_from_base(db, base, to_cur)
    if not r_from or not r_to:
        return None
    # amount(from) -> base -> to
    amount_in_base = amount / r_from
    return amount_in_base * r_to


# --------------------------------------------------------------------------- #
# 已经发生的付款和收款：按记账当时的汇率折好，之后汇率再变也不改历史
# --------------------------------------------------------------------------- #
RECORDS = (RenewalLog, SharePayment, KeepLog)


@event.listens_for(Session, "before_flush")
def _freeze_new_records(db: Session, *_) -> None:
    """新记录入库前自动折好；放在这里，网页、Telegram 按钮、自动扣款、备份恢复都不会漏。"""
    for r in db.new:
        if isinstance(r, RECORDS) and r.base_amount is None and (user := db.get(User, r.user_id)):
            value = convert_known(db, r.amount or 0, r.currency or user.base_currency, user.base_currency)
            if value is not None:
                r.base_amount, r.base_currency = round(value, 2), user.base_currency


def freeze_missing(db: Session) -> None:
    """给还没折过的旧记录补上（没有汇率的先跳过，下次启动再补）。"""
    for model in RECORDS:
        rows = db.execute(
            select(model.id, model.amount, model.currency, User.base_currency)
            .join(User, User.id == model.user_id).where(model.base_amount.is_(None))
        ).all()
        for id_, amount, currency, base in rows:
            value = convert_known(db, amount or 0, currency, base)
            if value is not None:
                db.execute(update(model).where(model.id == id_).values(base_amount=round(value, 2), base_currency=base))


def recorded(db: Session, r, base: str) -> float:
    """一条付款或收款记录值多少基准货币：用当时折好的数；没有、或后来换了基准货币，才按现在的汇率算。"""
    if r.base_amount is not None and r.base_currency == base:
        return r.base_amount
    return convert(db, r.amount, r.currency, base)
