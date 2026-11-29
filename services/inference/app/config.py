from __future__ import annotations

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Runtime configuration, overridable via environment variables or `.env`."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    allowed_origins: str = "http://localhost:3000"
    models_dir: Path = SERVICE_ROOT / "models"
    data_dir: Path = SERVICE_ROOT / "data"

    # Studio endpoints (sample upload + training). Disable on public deployments.
    enable_training: bool = True
    # Optional shared secret for the Studio endpoints (Bearer token).
    admin_token: str | None = None

    # Recognition defaults (clients may override threshold per session).
    default_threshold: float = 0.6
    pause_ms: int = 700
    max_frames_per_second: int = 40
    device: str = "cpu"

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


settings = Settings()
