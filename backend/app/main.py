from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.database.base import Base
from app.database.connection import SessionLocal, engine
from app.database.seed import initialize_system
import app.models.database_models  # noqa: F401
from app.routers import (
    alerts,
    analysis,
    dashboard,
    datasets,
    experiments,
    feedback,
    health,
    models,
    monitoring,
    requests,
    settings as settings_router,
    simulation,
)
from app.services.simulation_service import simulation_manager
from app.utils.logging_config import setup_logging
from app.websocket.manager import ws_manager

setup_logging(debug=settings.DEBUG)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    logger.info("Starting %s v%s (%s)", settings.APP_NAME, settings.APP_VERSION, settings.APP_ENV)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        initialize_system(db)
    finally:
        db.close()
    yield
    await simulation_manager.stop()
    logger.info("Shutting down %s", settings.APP_NAME)


app = FastAPI(
    title="APIShield API",
    description=(
        "Defensive Machine Learning-Based API Threat Detection & Behavioral Anomaly Monitoring Platform. "
        "Local academic/demonstration environment."
    ),
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def safe_global_exception_handler(_request: Request, exc: Exception):
    logger.exception("Unhandled exception: %s", exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error. Check server logs for diagnostic details."},
    )


app.include_router(health.router)
app.include_router(analysis.router)
app.include_router(requests.router)
app.include_router(alerts.router)
app.include_router(dashboard.router)
app.include_router(simulation.router)
app.include_router(models.router)
app.include_router(datasets.router)
app.include_router(experiments.router)
app.include_router(monitoring.router)
app.include_router(settings_router.router)
app.include_router(feedback.router)


@app.websocket("/ws/events")
async def websocket_events(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        while True:
            # Keep connection alive; ignore client messages safely
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)
