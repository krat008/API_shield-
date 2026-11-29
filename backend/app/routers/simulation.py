from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.schemas import (
    SimulationGenerateInput,
    SimulationStartInput,
    SimulationStatusResponse,
)
from app.services.simulation_service import simulation_manager

router = APIRouter(prefix="/api/simulation", tags=["Traffic Simulator"])


@router.post("/start", response_model=SimulationStatusResponse)
async def start_simulation(payload: SimulationStartInput):
    return await simulation_manager.start(
        profile=payload.profile,
        rate_per_second=payload.rate_per_second,
        attack_percentage=payload.attack_percentage,
        duration_seconds=payload.duration_seconds,
    )


@router.post("/stop", response_model=SimulationStatusResponse)
async def stop_simulation():
    return await simulation_manager.stop()


@router.post("/generate")
def generate_batch_traffic(payload: SimulationGenerateInput, db: Session = Depends(get_db)):
    generated = simulation_manager.generate_batch(
        db=db,
        profile=payload.profile,
        count=payload.count,
        attack_percentage=payload.attack_percentage,
    )
    return {
        "generated_count": len(generated),
        "simulation_flag": True,
        "results": generated,
    }


@router.get("/status", response_model=SimulationStatusResponse)
def get_simulation_status():
    return simulation_manager.status()


@router.delete("/events")
def clear_simulated_traffic(db: Session = Depends(get_db)):
    """Delete ONLY simulation-generated records; preserves uploaded datasets and trained models."""
    deleted = simulation_manager.clear_simulated_events(db)
    return {"status": "cleared", **deleted}
