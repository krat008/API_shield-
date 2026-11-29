from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.schemas import AnalyzeRequestInput, AnalyzeResponse
from app.services.analysis_service import analyze_and_persist

router = APIRouter(prefix="/api", tags=["Threat Analysis"])


@router.post("/analyze", response_model=AnalyzeResponse)
def analyze_request(payload: AnalyzeRequestInput, db: Session = Depends(get_db)):
    """Analyze a single API request payload and telemetry using ML + Anomaly + Rules."""
    return analyze_and_persist(db, payload)
