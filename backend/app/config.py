from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import PrivateAttr

from app.secrets_store import INSECURE_SECRETS, resolve_jwt_secret

APP_NAME = "小账房"   # 显示给人看的名字（本 fork；上游叫「省心订阅 EasySub」）


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")
    _legacy_jwt_secret: str | None = PrivateAttr(default=None)

    @property
    def legacy_jwt_secret(self) -> str | None:
        return self._legacy_jwt_secret

    # 基础（数据库连接已改为运行时由网页安装向导配置，不再用环境变量）
    jwt_secret: str = "change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 14
    tz: str = "Asia/Shanghai"

    # Telegram
    telegram_bot_token: str = ""

    # 汇率
    exchange_api_base: str = "USD"
    exchange_api_url: str = "https://open.er-api.com/v6/latest/"
    exchange_api_key: str = ""

    # 提醒
    reminder_scan_time: str = "09:00"

    # 公网安全（本 fork）：默认都收紧，需要时用环境变量打开
    allow_registration: bool = False          # 已有账号后还能不能注册；第一个账号（管理员）总是可以注册
    enable_api_docs: bool = False             # /docs、/redoc、/openapi.json，开发时才开
    cors_origins: str = ""                    # 允许跨站调用接口的网址，逗号分隔；网页和接口同域，平时用不到

    # 注册审核 / 邮件（SMTP）
    require_admin_approval: bool = False      # 新用户注册是否需管理员审核（debug19：默认关闭，注册后直接可登录）
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_tls: bool = True

    # Automatic full backups require a separate portable encryption password.
    backup_password: str = ""
    outbound_private_allowlist: str = ""

    # 首个管理员
    admin_username: str = "admin"
    admin_password: str = ""
    admin_email: str = "admin@example.com"


@lru_cache
def get_settings() -> Settings:
    resolved = Settings()
    configured = resolved.jwt_secret
    resolved.jwt_secret = resolve_jwt_secret(configured)
    if configured in INSECURE_SECRETS:
        resolved._legacy_jwt_secret = configured
    return resolved


settings = get_settings()
