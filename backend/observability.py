import json
import uuid
from pathlib import Path
from typing import Any

from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.models import AuditEvent, User

EVAL_RESULTS_PATH = Path(__file__).resolve().parent.parent / "evals" / "latest_results.json"
STRICT_RESULTS_PATH = EVAL_RESULTS_PATH.with_name("strict_results.json")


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
    # User-specific lifetime counts; recent events are a separate bounded view.
    scoped = db.query(AuditEvent).filter(AuditEvent.user_id == user.id)
    events = scoped.order_by(AuditEvent.created_at.desc()).limit(20).all()
    tool_count = scoped.filter(AuditEvent.event_type == "tool_call").count()
    block_count = scoped.filter(AuditEvent.event_type == "guardrail_block").count()
    avg_tool_ms = db.query(func.avg(AuditEvent.duration_ms)).filter(
        AuditEvent.user_id == user.id, AuditEvent.event_type == "tool_call"
    ).scalar() or 0.0

    eval_summary = None
    for path, source in ((STRICT_RESULTS_PATH, "strict_snapshot"), (EVAL_RESULTS_PATH, "historical_snapshot")):
        if not path.is_file():
            continue
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(raw, dict) or not isinstance(raw.get("results"), list):
                continue
            # A filesystem modification time is not the date an evaluation ran.
            eval_summary = {**raw, "source": source, "recorded_at": raw.get("recorded_at")}
            break
        except (ValueError, OSError):
            continue

    return {
        "total_tool_executions": tool_count,
        "total_guardrail_blocks": block_count,
        "avg_tool_latency_ms": round(avg_tool_ms, 1),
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
