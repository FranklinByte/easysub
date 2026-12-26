from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, EmailStr, Field, field_validator

from app import contact_links

# 本 fork：保号卡
KeepAction = Literal["topup", "sms", "call", "data", "spend", "other", "none"]   # none = 永久有效，不用保号
KeepFrom = Literal["today", "due"]


# ---------- Auth ----------
class RegisterIn(BaseModel):
    username: str
    email: EmailStr
    password: str


class LoginIn(BaseModel):
    username: str
    password: str


class TokenOut(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class RefreshIn(BaseModel):
    refresh_token: str


# ---------- User ----------
class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: str
    email: str
    is_admin: bool
    is_active: bool
    insecure_default_password: bool
    locale: str
    theme: str
    base_currency: str
    category_order: list[int] | None = None
    telegram_enabled: bool
    telegram_bot_token: str | None
    telegram_chat_id: str | None
    telegram_admin_id: str | None
    telegram_api_base: str | None
    telegram_proxy: str | None
    monthly_budget: float | None = None
    notify_settings: dict | None = None
    totp_enabled: bool = False


class UserUpdate(BaseModel):
    locale: str | None = None
    theme: str | None = None
    base_currency: str | None = None
    category_order: list[int] | None = None
    telegram_enabled: bool | None = None
    telegram_bot_token: str | None = None
    telegram_chat_id: str | None = None
    telegram_admin_id: str | None = None
    telegram_api_base: str | None = None
    telegram_proxy: str | None = None
    monthly_budget: float | None = None
    notify_settings: dict | None = None


# ---------- Category ----------
class CategoryIn(BaseModel):
    name: str
    icon: str | None = None
    color: str | None = None
    sort: int = 0


class CategoryOut(CategoryIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    is_system: bool


# ---------- Payment method ----------
class PaymentMethodIn(BaseModel):
    name: str
    icon: str | None = None


class PaymentMethodOut(PaymentMethodIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    is_system: bool


# ---------- Currency ----------
class CurrencyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    code: str
    name: str
    symbol: str
    is_custom: bool


class CurrencyIn(BaseModel):
    code: str
    name: str
    symbol: str = ""
    rate_to_base: float | None = None  # 自定义货币可手动指定相对基准货币的汇率


# ---------- Subscription ----------
class SubscriptionIn(BaseModel):
    billing_anchor_day: int | None = Field(default=None, ge=1, le=31)
    name: str
    plan: str | None = None
    icon: str | None = None
    url: str | None = None
    notes: str | None = None
    remark: str | None = None
    ipv4: str | None = None
    ipv6: str | None = None
    vendor: str | None = None
    country: str | None = None
    subscribed_on: date | None = None
    phone_number: str | None = Field(default=None, max_length=32)
    keep_action: KeepAction | None = None
    keep_detail: str | None = Field(default=None, max_length=255)
    keep_from: KeepFrom | None = None
    grace_days: int | None = Field(default=None, ge=0, le=3650)
    balance: float | None = Field(default=None, allow_inf_nan=False)
    balance_on: date | None = None
    last_renewed_at: date | None = None   # 本 fork：保号卡的上次保号日（表单里手填）
    category_id: int | None = None
    payment_method_id: int | None = None
    bundle_id: int | None = None
    amount: float = 0.0
    currency: str = "CNY"
    billing_type: str = "recurring"      # recurring | one_time | collect
    cycle: str = "month"                 # day | week | month | year
    cycle_count: int = 1
    start_date: date | None = None
    next_renewal_date: date | None = None
    end_date: date | None = None
    is_active: bool = True
    auto_renew: bool = True
    show_in_calendar: bool = True
    family_members: list[str] | None = None
    remind_days_before: str = "7,3,1,0"
    trial_end: date | None = None
    cancel_by: date | None = None
    card_last4: str | None = None
    card_expiry: str | None = None


class SubscriptionUpdate(BaseModel):
    billing_anchor_day: int | None = Field(default=None, ge=1, le=31)
    name: str | None = None
    plan: str | None = None
    icon: str | None = None
    url: str | None = None
    notes: str | None = None
    remark: str | None = None
    ipv4: str | None = None
    ipv6: str | None = None
    vendor: str | None = None
    country: str | None = None
    subscribed_on: date | None = None
    phone_number: str | None = Field(default=None, max_length=32)
    keep_action: KeepAction | None = None
    keep_detail: str | None = Field(default=None, max_length=255)
    keep_from: KeepFrom | None = None
    grace_days: int | None = Field(default=None, ge=0, le=3650)
    balance: float | None = Field(default=None, allow_inf_nan=False)
    balance_on: date | None = None
    last_renewed_at: date | None = None
    category_id: int | None = None
    payment_method_id: int | None = None
    bundle_id: int | None = None
    amount: float | None = None
    currency: str | None = None
    billing_type: str | None = None
    cycle: str | None = None
    cycle_count: int | None = None
    start_date: date | None = None
    next_renewal_date: date | None = None
    end_date: date | None = None
    is_active: bool | None = None
    auto_renew: bool | None = None
    show_in_calendar: bool | None = None
    family_members: list[str] | None = None
    remind_days_before: str | None = None
    trial_end: date | None = None
    cancel_by: date | None = None
    card_last4: str | None = None
    card_expiry: str | None = None


class SubscriptionOut(BaseModel):
    billing_anchor_day: int | None = None
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    plan: str | None
    icon: str | None
    url: str | None
    notes: str | None
    remark: str | None = None
    ipv4: str | None = None
    ipv6: str | None = None
    vendor: str | None = None
    country: str | None = None
    subscribed_on: date | None = None
    phone_number: str | None = None
    keep_action: str | None = None
    keep_detail: str | None = None
    keep_from: str | None = None
    grace_days: int | None = None
    balance: float | None = None
    balance_on: date | None = None
    category_id: int | None
    payment_method_id: int | None
    bundle_id: int | None
    amount: float
    currency: str
    billing_type: str
    cycle: str
    cycle_count: int
    start_date: date
    next_renewal_date: date | None
    end_date: date | None
    last_renewed_at: date | None = None
    is_active: bool
    auto_renew: bool
    show_in_calendar: bool
    sort: int = 0
    family_members: list[str] | None
    remind_days_before: str
    trial_end: date | None = None
    cancel_by: date | None = None
    card_last4: str | None = None
    card_expiry: str | None = None
    created_at: datetime
    # 派生字段
    amount_in_base: float | None = None
    member_count: int = 0   # 在车的车友数（本 fork）
    vacant_count: int = 0   # 空位数（本 fork）


# ---------- Bundle ----------
class BundleIn(BaseModel):
    name: str
    note: str | None = None


class BundleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    note: str | None


# ---------- Dashboard / Reports ----------
class RenewalOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    subscription_id: int
    paid_on: date
    amount: float
    currency: str
    prev_due: date | None
    new_due: date | None
    source: str
    note: str | None
    created_at: datetime


class DashboardOut(BaseModel):
    base_currency: str
    month_spend: float
    year_spend: float
    month_income: float = 0.0   # 本 fork：在车车友每月车费合计
    month_net: float = 0.0      # 本 fork：车费 - 支出，正数是结余
    channels_enabled: int = 0   # 本 fork：启用的通知渠道数，0 时界面要提醒去配置
    active_count: int
    monthly_budget: float | None = None
    upcoming: list[SubscriptionOut]
    recent: list[SubscriptionOut]


class TelegramTestIn(BaseModel):
    bot_token: str | None = None
    chat_id: str | None = None


# ---------- Admin ----------
class AdminUserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: str
    email: str
    is_admin: bool
    is_active: bool
    email_verified: bool = True
    is_approved: bool = True
    created_at: datetime
    subscription_count: int = 0


class AdminUserCreate(BaseModel):
    username: str
    email: EmailStr
    password: str
    is_admin: bool = False


class AdminUserUpdate(BaseModel):
    is_admin: bool | None = None
    is_active: bool | None = None
    is_approved: bool | None = None
    password: str | None = None


# ---------- 车友 / 收款记录（本 fork 新增） ----------
Contact = Annotated[str | None, BeforeValidator(contact_links.normalize)]


class ShareMemberIn(BaseModel):
    name: str = Field(min_length=1, max_length=64)
    contact: Contact = Field(default=None, max_length=128)
    amount: float = Field(default=0.0, ge=0)
    currency: str | None = Field(default=None, max_length=8)   # 为空时用母号的货币
    cycle: str = "month"                                      # day | week | month | year
    cycle_count: int = Field(default=1, ge=1, le=120)
    next_due_date: date | None = None                         # 为空时用母号的下次续费日
    joined_on: date | None = None
    remind_days_before: str = Field(default="3,1,0", max_length=64)
    is_active: bool = True
    vacant: bool = False                                      # 空位：还没人上车，不提醒、不计入应收
    notes: str | None = None
    sort: int = 0


class ShareMemberUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=64)
    contact: Contact = Field(default=None, max_length=128)
    amount: float | None = Field(default=None, ge=0)
    currency: str | None = Field(default=None, max_length=8)
    cycle: str | None = None
    cycle_count: int | None = Field(default=None, ge=1, le=120)
    next_due_date: date | None = None
    joined_on: date | None = None
    remind_days_before: str | None = Field(default=None, max_length=64)
    is_active: bool | None = None
    vacant: bool | None = None
    notes: str | None = None
    sort: int | None = None


class ShareMemberOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    subscription_id: int
    name: str
    contact: str | None
    amount: float
    currency: str
    cycle: str
    cycle_count: int
    next_due_date: date | None
    billing_anchor_day: int | None = None
    joined_on: date | None
    remind_days_before: str
    is_active: bool
    vacant: bool = False
    notes: str | None
    sort: int
    created_at: datetime
    # 派生字段
    amount_in_base: float | None = None
    total_paid_in_base: float = 0.0
    payment_count: int = 0
    last_paid_on: date | None = None


class SharePayIn(BaseModel):
    amount: float | None = Field(default=None, ge=0)   # 为空时按车友每期金额
    paid_on: date | None = None                        # 为空时为今天
    mode: str = "due"                                  # due：从原缴费日顺延；today：从今天起算
    note: str | None = Field(default=None, max_length=255)


class SharePaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    member_id: int
    amount: float
    currency: str
    paid_on: date
    prev_due_date: date | None
    new_due_date: date | None
    note: str | None
    created_at: datetime


# ---------- 保号记录（本 fork 新增） ----------
class KeepIn(BaseModel):
    done_on: date | None = None                        # 哪天做的保号操作，为空时为今天
    mode: KeepFrom | None = None                       # 为空时按卡片设置（keep_from，默认 today）
    amount: float | None = Field(default=None, ge=0, allow_inf_nan=False)   # 为空时按每次费用
    balance: float | None = Field(default=None, allow_inf_nan=False)        # 填了就更新卡内余额
    note: str | None = Field(default=None, max_length=255)


class KeepRuleIn(BaseModel):
    """一家运营商的保号规则；同一个国家的同一家只存一条。"""
    model_config = ConfigDict(str_strip_whitespace=True)
    country: str | None = Field(default=None, max_length=64)
    vendor: str = Field(min_length=1, max_length=128)
    summary: str = Field(min_length=1, max_length=255)
    detail: str | None = Field(default=None, max_length=5000)
    url: str | None = Field(default=None, max_length=512)
    checked_on: date | None = None

    @field_validator("country", "detail", "url")
    @classmethod
    def _blank_is_none(cls, v):
        return v or None

    @field_validator("url")
    @classmethod
    def _web_url_only(cls, v):
        if v and not v.lower().startswith(("https://", "http://")):
            raise ValueError("出处要填 http:// 或 https:// 开头的网址")
        return v


class KeepRuleOut(KeepRuleIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class KeepLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    subscription_id: int
    done_on: date
    action: str | None
    amount: float
    currency: str
    prev_due: date | None
    new_due: date | None
    balance: float | None
    note: str | None
    created_at: datetime
