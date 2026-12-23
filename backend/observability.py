import json
import uuid
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from backend.models import AuditEvent, User

EVAL_RESULTS_PATH = Path(__file__).resolve().parent.parent / "evals" / "latest_results.json"


def record_audit_event(
    db: Session,
    *,
    user_id: str | None,
    event_type: str,
    name: str,
    status: str,
    duration_ms: float = 0.0,
    detail: str = "",
) -> None:
    try:
        db.add(
            AuditEvent(
                id=f"aud_{uuid.uuid4().hex[:14]}",
                user_id=user_id,
                event_type=event_type,
                name=name,
                status=status,
                duration_ms=round(duration_ms, 2),
                detail=detail[:500],
            )
        )
        db.commit()
    except Exception:
        db.rollback()


def get_insights_summary(db: Session, user: User) -> dict[str, Any]:
    events = (
        db.query(AuditEvent)
        .filter((AuditEvent.user_id == user.id) | (AuditEvent.user_id.is_(None)))
        .order_by(AuditEvent.created_at.desc())
        .limit(40)
        .all()
    )

    tool_events = [e for e in events if e.event_type == "tool_call"]
    guardrail_blocks = [e for e in events if e.event_type == "guardrail_block"]
    avg_tool_ms = (
        round(sum(e.duration_ms for e in tool_events) / len(tool_events), 1)
        if tool_events
        else 0.0
    )

    eval_summary = None
    if EVAL_RESULTS_PATH.exists():
        try:
            raw = json.loads(EVAL_RESULTS_PATH.read_text(encoding="utf-8"))
            mtime = EVAL_RESULTS_PATH.stat().st_mtime
            from datetime import datetime, timezone
            eval_summary = {
                **{k: v for k, v in raw.items() if k != "results"},
                "source": "historical_snapshot",
                "recorded_at": datetime.fromtimestamp(mtime, tz=timezone.utc).isoformat(),
            }
        except Exception:
            eval_summary = None

    return {
        "total_tool_executions": len(tool_events),
        "total_guardrail_blocks": len(guardrail_blocks),
        "avg_tool_latency_ms": avg_tool_ms,
        "recent_events": [
            {
                "id": e.id,
                "event_type": e.event_type,
                "name": e.name,
                "status": e.status,
                "duration_ms": e.duration_ms,
                "detail": e.detail,
                "created_at": e.created_at.isoformat() if e.created_at else None,
            }
            for e in events[:20]
        ],
        "eval_summary": eval_summary,
    }
