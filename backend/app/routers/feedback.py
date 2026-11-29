from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.database_models import Feedback, RequestEvent
from app.models.schemas import FeedbackCreateInput

router = APIRouter(prefix="/api/feedback", tags=["Analyst Feedback"])


@router.post("")
def create_feedback(payload: FeedbackCreateInput, db: Session = Depends(get_db)):
    ev = db.query(RequestEvent).filter(RequestEvent.id == payload.request_event_id).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Request event not found.")
    fb = Feedback(
        request_event_id=payload.request_event_id,
        feedback_type=payload.feedback_type,
        analyst_comment=payload.analyst_comment,
    )
    db.add(fb)
    db.commit()
    db.refresh(fb)
    return {
        "id": fb.id,
        "request_event_id": fb.request_event_id,
        "feedback_type": fb.feedback_type,
        "analyst_comment": fb.analyst_comment,
        "created_at": fb.created_at.isoformat(),
    }


@router.get("")
def list_feedback(db: Session = Depends(get_db)):
    rows = db.query(Feedback).order_by(desc(Feedback.created_at)).limit(100).all()
    return [
        {
            "id": r.id,
            "request_event_id": r.request_event_id,
            "feedback_type": r.feedback_type,
            "analyst_comment": r.analyst_comment,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]
