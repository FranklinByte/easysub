import secrets
from datetime import date, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.mysql import LONGTEXT

from app.database import Base


def new_auth_version() -> int:
    # 为后续递增保留有符号 INT 的高位空间。
    return secrets.randbelow(2**30) + 1


class User(Base):
    __tablename__ = "users"

    @property
    def insecure_default_password(self) -> bool:
        from app.security import insecure_default_password
        return insecure_default_password(self.password_hash)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    # 注册审核流程
    email_verified: Mapped[bool] = mapped_column(Boolean, default=True)
    is_approved: Mapped[bool] = mapped_column(Boolean, default=True)
    email_code: Mapped[str | None] = mapped_column(String(16), nullable=True)
    email_code_expires: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    auth_version: Mapped[int] = mapped_column(Integer, default=new_auth_version)
    totp_pending_secret: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reset_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reset_code_expires: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    reset_code_sent_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    reset_code_attempts: Mapped[int] = mapped_column(Integer, default=0)
    email_code_sent_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    email_code_attempts: Mapped[int] = mapped_column(Integer, default=0)

    # 偏好
    locale: Mapped[str] = mapped_column(String(8), default="zh")        # zh | en | ru
    theme: Mapped[str] = mapped_column(String(32), default="light")
    base_currency: Mapped[str] = mapped_column(String(8), default="CNY")
    # 订阅管理页的分类显示顺序（分类 id 列表，按用户拖拽保存）
    category_order: Mapped[list | None] = mapped_column(JSON, nullable=True)

    # Telegram 通知设置（网页可配）
    telegram_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    telegram_bot_token: Mapped[str | None] = mapped_column(String(128), nullable=True)
    telegram_chat_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    telegram_admin_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    telegram_api_base: Mapped[str | None] = mapped_column(String(255), nullable=True)  # TG API 反代
    telegram_proxy: Mapped[str | None] = mapped_column(String(255), nullable=True)      # HTTP 代理

    # 多渠道通知配置（飞书 / QQ / Bark / Email / Pushplus / Webhook + Telegram）
    notify_config: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # 日历订阅（.ics）令牌：用于生成可在 Apple/Google 日历订阅的私有链接
    calendar_token: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)

    # 月度预算（基准货币）；超支时仪表盘预警
    monthly_budget: Mapped[float | None] = mapped_column(Float, nullable=True)
    # 通知相关设置：免打扰时段、每周汇总等（{quiet_start,quiet_end,digest_enabled,digest_weekday}）
    notify_settings: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # 两步验证（TOTP）
    totp_secret: Mapped[str | None] = mapped_column(String(64), nullable=True)
    totp_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    # 本 fork：异地备份（发到自己的 Telegram）。{enabled, password(加密), last_ok, last_try, last_error}
    offsite_backup: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    subscriptions: Mapped[list["Subscription"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(64))
    icon: Mapped[str | None] = mapped_column(String(128), nullable=True)
    color: Mapped[str | None] = mapped_column(String(16), nullable=True)
    is_system: Mapped[bool] = mapped_column(Boolean, default=False)
    sort: Mapped[int] = mapped_column(Integer, default=0)


class PaymentMethod(Base):
    __tablename__ = "payment_methods"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(64))
    icon: Mapped[str | None] = mapped_column(String(128), nullable=True)
    is_system: Mapped[bool] = mapped_column(Boolean, default=False)


class Currency(Base):
    __tablename__ = "currencies"

    code: Mapped[str] = mapped_column(String(8), primary_key=True)
    name: Mapped[str] = mapped_column(String(64))
    symbol: Mapped[str] = mapped_column(String(8), default="")
    is_custom: Mapped[bool] = mapped_column(Boolean, default=False)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)


class ExchangeRate(Base):
    __tablename__ = "exchange_rates"
    __table_args__ = (UniqueConstraint("base", "quote", name="uq_base_quote"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    base: Mapped[str] = mapped_column(String(8), index=True)
    quote: Mapped[str] = mapped_column(String(8), index=True)
    rate: Mapped[float] = mapped_column(Float)
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class Subscription(Base):
    __tablename__ = "subscriptions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)

    name: Mapped[str] = mapped_column(String(128))
    plan: Mapped[str | None] = mapped_column(String(128), nullable=True)   # 套餐：高级版/专业版等
    icon: Mapped[str | None] = mapped_column(String(512), nullable=True)
    url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    remark: Mapped[str | None] = mapped_column(String(255), nullable=True)  # 个性化备注（卡片上展示）
    ipv4: Mapped[str | None] = mapped_column(String(64), nullable=True)     # VPS：IPv4 地址
    ipv6: Mapped[str | None] = mapped_column(String(64), nullable=True)     # VPS：IPv6 地址
    # 本 fork 新增：商家、国家/地区（服务器）、订阅时间（用户手动填写，续费时不会改动）
    vendor: Mapped[str | None] = mapped_column(String(128), nullable=True)
    country: Mapped[str | None] = mapped_column(String(64), nullable=True)
    subscribed_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    # 本 fork：保号卡（eSIM / 实体卡）。keep_action 有值 = 这条订阅是一张保号卡，
    # 截止日用 next_renewal_date，每次保号延长多久用 cycle / cycle_count，每次费用用 amount。
    phone_number: Mapped[str | None] = mapped_column(String(32), nullable=True)
    keep_action: Mapped[str | None] = mapped_column(String(16), nullable=True)   # topup|sms|call|data|spend|other
    keep_detail: Mapped[str | None] = mapped_column(String(255), nullable=True)  # 具体怎么做：发 1 条短信到…
    keep_from: Mapped[str | None] = mapped_column(String(8), nullable=True)      # today=从操作当天起算 | due=从原截止日顺延
    grace_days: Mapped[int | None] = mapped_column(Integer, nullable=True)       # 过期后多少天号码被回收
    balance: Mapped[float | None] = mapped_column(Float, nullable=True)          # 卡内余额（手填，币种同 currency）
    balance_on: Mapped[date | None] = mapped_column(Date, nullable=True)         # 余额更新日期

    category_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id"), nullable=True)
    payment_method_id: Mapped[int | None] = mapped_column(
        ForeignKey("payment_methods.id"), nullable=True
    )
    bundle_id: Mapped[int | None] = mapped_column(ForeignKey("bundles.id"), nullable=True)

    amount: Mapped[float] = mapped_column(Float, default=0.0)
    currency: Mapped[str] = mapped_column(String(8), default="CNY")

    # recurring=周期订阅, one_time=一次性买断（永久购买）, collect=只收款（本 fork：自己不用付，只向车友收）
    billing_type: Mapped[str] = mapped_column(String(16), default="recurring")
    cycle: Mapped[str] = mapped_column(String(16), default="month")   # day|week|month|year
    cycle_count: Mapped[int] = mapped_column(Integer, default=1)

    start_date: Mapped[date] = mapped_column(Date, default=date.today)
    next_renewal_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    billing_anchor_day: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    last_renewed_at: Mapped[date | None] = mapped_column(Date, nullable=True)   # 最近付款/续费日

    # 试用期结束日 / 取消截止日：到点提醒，避免被自动扣费
    trial_end: Mapped[date | None] = mapped_column(Date, nullable=True)
    cancel_by: Mapped[date | None] = mapped_column(Date, nullable=True)
    # 付款卡尾号与有效期（MM/YY）：卡快到期时提醒更换
    card_last4: Mapped[str | None] = mapped_column(String(8), nullable=True)
    card_expiry: Mapped[str | None] = mapped_column(String(8), nullable=True)

    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    auto_renew: Mapped[bool] = mapped_column(Boolean, default=True)
    show_in_calendar: Mapped[bool] = mapped_column(Boolean, default=True)   # 与日历互动
    sort: Mapped[int] = mapped_column(Integer, default=0)   # 同分类内的拖拽排序

    # 家庭共享成员（JSON 数组，如 ["爸爸","妈妈"]）
    family_members: Mapped[list | None] = mapped_column(JSON, nullable=True)

    # 提醒：提前 N 天（逗号分隔）。默认倒数 7 天起每天提醒，用户可自定义。
    remind_days_before: Mapped[str] = mapped_column(String(64), default="7,3,1,0")

    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    user: Mapped["User"] = relationship(back_populates="subscriptions")
    category: Mapped["Category | None"] = relationship()
    payment_method: Mapped["PaymentMethod | None"] = relationship()
    # 车友（合租成员）：删除订阅时一并删除车友及其收款记录
    members: Mapped[list["ShareMember"]] = relationship(
        back_populates="subscription", cascade="all, delete-orphan", order_by="ShareMember.sort"
    )
    # 续费记录：删除订阅时一并删除
    renewals: Mapped[list["RenewalLog"]] = relationship(
        back_populates="subscription", cascade="all, delete-orphan", order_by="RenewalLog.id"
    )
    # 保号记录：删除订阅时一并删除
    keep_logs: Mapped[list["KeepLog"]] = relationship(
        back_populates="subscription", cascade="all, delete-orphan", order_by="KeepLog.id"
    )


class ShareMember(Base):
    """车友：和用户合租某个订阅（母号）的人，按自己的周期向用户缴费。本 fork 新增。"""
    __tablename__ = "share_members"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    subscription_id: Mapped[int] = mapped_column(ForeignKey("subscriptions.id"), index=True)

    name: Mapped[str] = mapped_column(String(64))
    contact: Mapped[str | None] = mapped_column(String(128), nullable=True)   # 微信名 / 联系方式备注
    amount: Mapped[float] = mapped_column(Float, default=0.0)                 # 每期应缴
    currency: Mapped[str] = mapped_column(String(8), default="CNY")
    cycle: Mapped[str] = mapped_column(String(16), default="month")           # day|week|month|year
    cycle_count: Mapped[int] = mapped_column(Integer, default=1)
    next_due_date: Mapped[date | None] = mapped_column(Date, nullable=True)   # 下次缴费日
    billing_anchor_day: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    joined_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    remind_days_before: Mapped[str] = mapped_column(String(64), default="3,1,0")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)            # False = 已下车
    vacant: Mapped[bool] = mapped_column(Boolean, default=False)              # True = 空位：车位定好了价，还没人上车
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    sort: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    subscription: Mapped["Subscription"] = relationship(back_populates="members")
    payments: Mapped[list["SharePayment"]] = relationship(
        back_populates="member", cascade="all, delete-orphan", order_by="SharePayment.id"
    )


class SharePayment(Base):
    """车友的一次缴费记录。prev_due_date / new_due_date 用于撤销时把下次缴费日还原。"""
    __tablename__ = "share_payments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    member_id: Mapped[int] = mapped_column(ForeignKey("share_members.id"), index=True)
    amount: Mapped[float] = mapped_column(Float, default=0.0)
    currency: Mapped[str] = mapped_column(String(8), default="CNY")
    base_amount: Mapped[float | None] = mapped_column(Float, nullable=True)        # 按记账当时的汇率折成基准货币，之后不再变
    base_currency: Mapped[str | None] = mapped_column(String(8), nullable=True)
    paid_on: Mapped[date] = mapped_column(Date, default=date.today)
    prev_due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    new_due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    note: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    member: Mapped["ShareMember"] = relationship(back_populates="payments")


class Bundle(Base):
    __tablename__ = "bundles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(128))
    note: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class ApiToken(Base):
    __tablename__ = "api_tokens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(64))
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class ActivityLog(Base):
    __tablename__ = "activity_log"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    username: Mapped[str | None] = mapped_column(String(64), nullable=True)
    level: Mapped[str] = mapped_column(String(16), default="info")   # info | warn | error
    action: Mapped[str] = mapped_column(String(64))
    detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), index=True)


class NotificationLog(Base):
    __tablename__ = "notification_log"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    subscription_id: Mapped[int] = mapped_column(ForeignKey("subscriptions.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    days_before: Mapped[int] = mapped_column(Integer)
    channel: Mapped[str] = mapped_column(String(16), default="telegram")
    status: Mapped[str] = mapped_column(String(16))         # sent | failed
    # 本 fork：事件唯一键（类型:编号:到期日:阶段），同一事件每个渠道只成功发一次；旧记录为空
    event_key: Mapped[str | None] = mapped_column(String(80), nullable=True, index=True)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    sent_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class SyncState(Base):
    __tablename__ = "sync_states"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    epoch: Mapped[str] = mapped_column(String(36))
    cursor: Mapped[int] = mapped_column(Integer, default=0)


class SyncRecord(Base):
    __tablename__ = "sync_records"
    __table_args__ = (UniqueConstraint("user_id", "kind", "entity_pk", name="uq_sync_entity"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(32))
    entity_pk: Mapped[str | None] = mapped_column(String(64), nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=0)
    seq: Mapped[int] = mapped_column(Integer, default=0)
    deleted: Mapped[bool] = mapped_column(Boolean, default=False)
    readonly: Mapped[bool] = mapped_column(Boolean, default=False)
    fingerprint: Mapped[str] = mapped_column(String(64), default="")
    payload: Mapped[str] = mapped_column(Text().with_variant(LONGTEXT(), "mysql"))


class SyncChange(Base):
    __tablename__ = "sync_changes"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    seq: Mapped[int] = mapped_column(Integer, primary_key=True)
    record_id: Mapped[str] = mapped_column(String(36))
    kind: Mapped[str] = mapped_column(String(32))
    version: Mapped[int] = mapped_column(Integer)
    deleted: Mapped[bool] = mapped_column(Boolean)
    readonly: Mapped[bool] = mapped_column(Boolean)
    payload: Mapped[str] = mapped_column(Text().with_variant(LONGTEXT(), "mysql"))


class SyncReceipt(Base):
    __tablename__ = "sync_receipts"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    device_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    operation_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    fingerprint: Mapped[str] = mapped_column(String(64))
    payload: Mapped[str] = mapped_column(Text().with_variant(LONGTEXT(), "mysql"))


class KeepLog(Base):
    """一次保号操作（本 fork）。prev_due / new_due 用于展示和撤销；undo 存撤销时要还原的其它字段。"""
    __tablename__ = "keep_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    subscription_id: Mapped[int] = mapped_column(ForeignKey("subscriptions.id"), index=True)
    done_on: Mapped[date] = mapped_column(Date, default=date.today)
    action: Mapped[str | None] = mapped_column(String(16), nullable=True)
    amount: Mapped[float] = mapped_column(Float, default=0.0)
    currency: Mapped[str] = mapped_column(String(8), default="CNY")
    base_amount: Mapped[float | None] = mapped_column(Float, nullable=True)        # 按记账当时的汇率折成基准货币，之后不再变
    base_currency: Mapped[str | None] = mapped_column(String(8), nullable=True)
    prev_due: Mapped[date | None] = mapped_column(Date, nullable=True)
    new_due: Mapped[date | None] = mapped_column(Date, nullable=True)
    balance: Mapped[float | None] = mapped_column(Float, nullable=True)   # 保号后的余额（填了才有）
    note: Mapped[str | None] = mapped_column(String(255), nullable=True)
    undo: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    subscription: Mapped["Subscription"] = relationship(back_populates="keep_logs")


class KeepRule(Base):
    """一家运营商的保号规则（本 fork）。按国家 + 运营商对应到保号卡，没有这家的卡也可以先记着。"""
    __tablename__ = "keep_rules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    country: Mapped[str | None] = mapped_column(String(64), nullable=True)
    vendor: Mapped[str] = mapped_column(String(128))
    summary: Mapped[str] = mapped_column(String(255))                         # 一句话：多久要做一次什么
    detail: Mapped[str | None] = mapped_column(Text, nullable=True)           # 哪些算、哪些不算、过期会怎样、花多少
    url: Mapped[str | None] = mapped_column(String(512), nullable=True)       # 规则出处
    checked_on: Mapped[date | None] = mapped_column(Date, nullable=True)      # 哪天查的
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class RenewalLog(Base):
    """一次续费（本 fork）：手动点「续费」，或自动扣款的订阅到期后自动顺延。保号卡的记录在 keep_logs。"""
    __tablename__ = "renewal_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    subscription_id: Mapped[int] = mapped_column(ForeignKey("subscriptions.id"), index=True)
    paid_on: Mapped[date] = mapped_column(Date, default=date.today, index=True)
    amount: Mapped[float] = mapped_column(Float, default=0.0)
    currency: Mapped[str] = mapped_column(String(8), default="CNY")
    base_amount: Mapped[float | None] = mapped_column(Float, nullable=True)        # 按记账当时的汇率折成基准货币，之后不再变
    base_currency: Mapped[str | None] = mapped_column(String(8), nullable=True)
    prev_due: Mapped[date | None] = mapped_column(Date, nullable=True)
    new_due: Mapped[date | None] = mapped_column(Date, nullable=True)
    source: Mapped[str] = mapped_column(String(8), default="manual")       # manual | auto
    note: Mapped[str | None] = mapped_column(String(255), nullable=True)
    undo: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    subscription: Mapped["Subscription"] = relationship(back_populates="renewals")


class ReminderRun(Base):
    """每个用户、每个渠道、每天一条：当天的合并提醒发了没有（本 fork）。

    服务在提醒时间没运行、或发送失败时，靠它知道还要补发；发过了就不再重复打扰。
    """
    __tablename__ = "reminder_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    day: Mapped[date] = mapped_column(Date, index=True)
    channel: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16), default="pending")     # pending | sent | failed
    deferred: Mapped[bool] = mapped_column(Boolean, default=False)         # 免打扰时段里压下了不急的，过后补发
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    last_try_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
