from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]  # .../project
BACKEND_DIR = Path(__file__).resolve().parents[1]  # .../project/backend


class Settings(BaseSettings):
    APP_NAME: str = "APIShield"
    APP_ENV: str = "development"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = False

    BACKEND_HOST: str = "0.0.0.0"
    BACKEND_PORT: int = 8000
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"

    DATABASE_URL: str = f"sqlite:///{(BASE_DIR / 'data' / 'apishield.db').as_posix()}"

    DATA_DIR: str = str(BASE_DIR / "data")
    MODELS_DIR: str = str(BASE_DIR / "models")
    MLFLOW_TRACKING_URI: str = str(BASE_DIR / "mlflow")
    ENABLE_MLFLOW: bool = True

    MAX_UPLOAD_SIZE_MB: int = 200
    MAX_SIMULATION_RATE_PER_SEC: int = 10
    MAX_SIMULATION_DURATION_SEC: int = 600

    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def data_path(self) -> Path:
        p = Path(self.DATA_DIR)
        return p if p.is_absolute() else (BACKEND_DIR / p).resolve()

    @property
    def uploads_path(self) -> Path:
        return self.data_path / "uploads"

    @property
    def processed_path(self) -> Path:
        return self.data_path / "processed"

    @property
    def demo_path(self) -> Path:
        return self.data_path / "demo"

    @property
    def models_path(self) -> Path:
        p = Path(self.MODELS_DIR)
        return p if p.is_absolute() else (BACKEND_DIR / p).resolve()

    @property
    def mlflow_path(self) -> Path:
        p = Path(self.MLFLOW_TRACKING_URI)
        return p if p.is_absolute() else (BACKEND_DIR / p).resolve()


settings = Settings()
