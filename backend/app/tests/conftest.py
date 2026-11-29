from pathlib import Path
import tempfile
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.database.base import Base
from app.database.connection import get_db
from app.database.seed import initialize_system
from app.main import app


@pytest.fixture(scope="session")
def test_dirs():
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "data" / "uploads").mkdir(parents=True)
        (root / "data" / "processed").mkdir(parents=True)
        (root / "data" / "demo").mkdir(parents=True)
        (root / "models").mkdir(parents=True)
        (root / "mlflow").mkdir(parents=True)
        yield root


@pytest.fixture(scope="session")
def test_engine(test_dirs):
    db_path = test_dirs / "test_apishield.db"
    engine = create_engine(
        f"sqlite:///{db_path.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _set_pragma(dbapi_conn, _):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    Base.metadata.create_all(bind=engine)
    return engine


@pytest.fixture(scope="session")
def client(test_dirs, test_engine):
    settings.DATA_DIR = str(test_dirs / "data")
    settings.MODELS_DIR = str(test_dirs / "models")
    settings.MLFLOW_TRACKING_URI = str(test_dirs / "mlflow")
    settings.ENABLE_MLFLOW = False  # Use fast local tracker in unit test suite

    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine, future=True)

    # Patch SessionLocal and engine in modules that create sessions or run lifespan
    import app.database.connection as conn_mod
    import app.main as main_mod
    import app.services.training_service as train_mod
    import app.services.simulation_service as sim_mod

    conn_mod.engine = test_engine
    conn_mod.SessionLocal = TestingSessionLocal
    main_mod.engine = test_engine
    main_mod.SessionLocal = TestingSessionLocal
    train_mod.SessionLocal = TestingSessionLocal
    sim_mod.SessionLocal = TestingSessionLocal

    db = TestingSessionLocal()
    try:
        initialize_system(db)
    finally:
        db.close()

    def override_get_db():
        db_sess = TestingSessionLocal()
        try:
            yield db_sess
        finally:
            db_sess.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as tc:
        yield tc
    app.dependency_overrides.clear()
