"""轻量级在线迁移：为已存在的表补齐新增列。

SQLAlchemy 的 create_all 只会创建缺失的「表」，不会给已存在的表加「列」。
对接用户已有 MySQL 的场景，这里在启动/初始化时检查并按需 ALTER TABLE。
MySQL 8 不支持 ADD COLUMN IF NOT EXISTS，因此先查 information_schema 再决定。
"""
import hashlib
import re

from sqlalchemy import inspect, select, text, update
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

# (表名, 列名, 列定义) —— 仅追加，不删除/改名，确保安全幂等
_COLUMNS = [
    ("subscriptions", "billing_anchor_day", "SMALLINT NULL"),
    ("users", "email_code_sent_at", "DATETIME NULL"),
    ("users", "auth_version", "INTEGER NOT NULL DEFAULT 0"),
    ("users", "totp_pending_secret", "VARCHAR(64) NULL"),
    ("users", "reset_code", "VARCHAR(64) NULL"),
    ("users", "reset_code_expires", "DATETIME NULL"),
    ("users", "reset_code_sent_at", "DATETIME NULL"),
    ("users", "reset_code_attempts", "INTEGER NOT NULL DEFAULT 0"),
    ("users", "email_code_attempts", "INTEGER NOT NULL DEFAULT 0"),
    ("subscriptions", "sort", "INT NOT NULL DEFAULT 0"),
    ("subscriptions", "last_renewed_at", "DATE NULL"),
    ("subscriptions", "remark", "VARCHAR(255) NULL"),
    ("subscriptions", "ipv4", "VARCHAR(64) NULL"),
    ("subscriptions", "ipv6", "VARCHAR(64) NULL"),
    ("users", "category_order", "JSON NULL"),
    ("users", "email_verified", "TINYINT(1) NOT NULL DEFAULT 1"),
    ("users", "is_approved", "TINYINT(1) NOT NULL DEFAULT 1"),
    ("users", "email_code", "VARCHAR(16) NULL"),
    ("users", "email_code_expires", "DATETIME NULL"),
    ("users", "telegram_admin_id", "VARCHAR(64) NULL"),
    ("users", "telegram_api_base", "VARCHAR(255) NULL"),
    ("users", "telegram_proxy", "VARCHAR(255) NULL"),
    ("users", "notify_config", "JSON NULL"),
    ("users", "calendar_token", "VARCHAR(64) NULL"),
    ("users", "monthly_budget", "DOUBLE NULL"),
    ("users", "notify_settings", "JSON NULL"),
    ("subscriptions", "trial_end", "DATE NULL"),
    ("subscriptions", "cancel_by", "DATE NULL"),
    ("subscriptions", "card_last4", "VARCHAR(8) NULL"),
    ("subscriptions", "card_expiry", "VARCHAR(8) NULL"),
    ("users", "totp_secret", "VARCHAR(64) NULL"),
    ("users", "totp_enabled", "TINYINT(1) NOT NULL DEFAULT 0"),
    # 本 fork 新增（车友表 share_members / share_payments 由 create_all 新建）
    ("subscriptions", "vendor", "VARCHAR(128) NULL"),
    ("subscriptions", "country", "VARCHAR(64) NULL"),
    ("subscriptions", "subscribed_on", "DATE NULL"),
    # 本 fork 2.1.4-local.3：保号卡（保号记录表 keep_logs 由 create_all 新建）
    ("subscriptions", "phone_number", "VARCHAR(32) NULL"),
    ("subscriptions", "keep_action", "VARCHAR(16) NULL"),
    ("subscriptions", "keep_detail", "VARCHAR(255) NULL"),
    ("subscriptions", "keep_from", "VARCHAR(8) NULL"),
    ("subscriptions", "grace_days", "INTEGER NULL"),
    ("subscriptions", "balance", "DOUBLE NULL"),
    ("subscriptions", "balance_on", "DATE NULL"),
    # 本 fork 2.1.4-local.5：车队空位
    ("share_members", "vacant", "TINYINT(1) NOT NULL DEFAULT 0"),
    # 本 fork 2.1.4-local.6（续费记录 renewal_logs、每日提醒状态 reminder_runs 由 create_all 新建）
    ("notification_log", "event_key", "VARCHAR(80) NULL"),
    ("users", "offsite_backup", "JSON NULL"),
    # 本 fork 2.1.4-local.15：付款、收款、保号记录按记账当时的汇率折好存下来
    *((table, column, ddl) for table in ("renewal_logs", "share_payments", "keep_logs")
      for column, ddl in (("base_amount", "DOUBLE NULL"), ("base_currency", "VARCHAR(8) NULL"))),
]


def _column_exists(conn, table: str, column: str) -> bool:
    return any(c['name'] == column for c in inspect(conn).get_columns(table))


def _table_exists(conn, table: str) -> bool:
    return inspect(conn).has_table(table)


def run_migrations(engine: Engine) -> None:
    """幂等补齐 MySQL / SQLite 列，并迁移旧 API Token。"""
    if engine is None:
        return
    mysql = engine.dialect.name == "mysql"
    with engine.begin() as conn:
        for table in (("sync_records", "sync_changes", "sync_receipts") if mysql else ()):
            data_type = conn.execute(text(
                "SELECT DATA_TYPE FROM information_schema.columns "
                "WHERE table_schema = DATABASE() AND table_name = :t AND column_name = 'payload'"
            ), {"t": table}).scalar()
            if data_type and data_type.lower() != "longtext":
                # Ciphertext grows beyond TEXT even for existing valid subscription notes.
                conn.execute(text(f"ALTER TABLE `{table}` MODIFY COLUMN `payload` LONGTEXT NOT NULL"))
                print(f"[migrate] 已扩展 {table}.payload 为 LONGTEXT")
        for table, column, ddl in _COLUMNS:
            try:
                if not _table_exists(conn, table):
                    continue
                if _column_exists(conn, table, column):
                    continue
                rendered = ddl if mysql else ddl.replace("TINYINT(1)", "INTEGER").replace("DOUBLE", "REAL")
                conn.execute(text(f"ALTER TABLE `{table}` ADD COLUMN `{column}` {rendered}"))
                print(f"[migrate] 已为 {table} 添加列 {column}")
            except Exception as e:  # noqa: BLE001
                print(f"[migrate] 跳过 {table}.{column}：{e}")
    _hash_legacy_api_tokens(engine)
    _freeze_old_records(engine)


def _freeze_old_records(engine: Engine) -> None:
    """以前的记录没存当时的汇率，按现在的汇率补一次，之后就固定了。"""
    from app.services import exchange

    tables = ("users", "exchange_rates", *(m.__tablename__ for m in exchange.RECORDS))
    if all(inspect(engine).has_table(t) for t in tables):
        with Session(engine) as db:
            exchange.freeze_missing(db)
            db.commit()


def _hash_legacy_api_tokens(engine: Engine) -> None:
    from app.models import ApiToken

    with engine.begin() as conn:
        if not inspect(conn).has_table("api_tokens"):
            return
        for identity, token in conn.execute(select(ApiToken.id, ApiToken.token)):
            # Legacy token_urlsafe(32) values are 43 characters, never 64 hex.
            if not re.fullmatch(r"[0-9a-fA-F]{64}", token):
                conn.execute(update(ApiToken).where(ApiToken.id == identity).values(
                    token=hashlib.sha256(token.encode()).hexdigest()))
