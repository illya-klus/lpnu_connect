"""Audit logging — both to stdout (for live tailing) and to the `audit_logs`
table (for retroactive review). Call sites pass a DB session when they want
the row persisted; passing None falls back to log-only.
"""

from __future__ import annotations

import json
import logging

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import request_id_var
from app.core.security.auth import CurrentUser
from app.models.audit_log import AuditLog

audit_logger = logging.getLogger("audit")


def log_admin_action(
    current_user: CurrentUser,
    action: str,
    target: str = "",
    *,
    target_type: str | None = None,
    metadata: dict | None = None,
) -> None:
    """Emit an audit log line. Always logs to stdout. Persistence is opt-in
    via `persist_admin_action` when you have an AsyncSession in scope.
    """
    audit_logger.info(
        "audit",
        extra={
            "actor_uid": current_user.uid,
            "actor_role": str(current_user.role),
            "action": action,
            "target": target,
            "target_type": target_type,
        },
    )


async def persist_admin_action(
    db: AsyncSession,
    current_user: CurrentUser,
    action: str,
    *,
    target_type: str | None = None,
    target_id: str | None = None,
    metadata: dict | None = None,
) -> None:
    """Write a row to audit_logs. Failures are swallowed and logged — an
    audit-log failure must never break the user-facing action.
    """
    log_admin_action(
        current_user,
        action,
        target=target_id or "",
        target_type=target_type,
        metadata=metadata,
    )
    try:
        row = AuditLog(
            actor_uid=current_user.uid,
            actor_role=str(current_user.role),
            action=action,
            target_type=target_type,
            target_id=target_id,
            metadata_json=json.dumps(metadata, ensure_ascii=False) if metadata else None,
            request_id=request_id_var.get(),
        )
        db.add(row)
        await db.commit()
    except Exception:  # pragma: no cover
        audit_logger.exception("failed to persist audit log row")
        try:
            await db.rollback()
        except Exception:
            pass
