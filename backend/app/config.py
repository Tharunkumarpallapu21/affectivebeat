"""Application settings loaded from environment variables with safe local defaults."""

from __future__ import annotations

import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = BASE_DIR / "data"
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", str(DATA_DIR / "uploads")))
EXPERIMENTS_OUT_DIR = BASE_DIR / "experiments" / "outputs"


class Settings:
    app_env: str = os.getenv("APP_ENV", "development")
    app_name: str = os.getenv(
        "APP_NAME",
        "Facial Emotion-Driven Intelligent Music Player",
    )
    # In dev, persist an auto-generated secret in a local gitignored file so restarts keep sessions valid
    _env_secret: str = os.getenv("SECRET_KEY", "")
    token_expire_hours: int = int(os.getenv("TOKEN_EXPIRE_HOURS", "24"))
    database_url: str = os.getenv(
        "DATABASE_URL",
        f"sqlite:///{(DATA_DIR / 'emotion_music.db').as_posix()}",
    )
    cors_origins: list[str] = [
        o.strip()
        for o in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000,http://127.0.0.1:8000",
        ).split(",")
        if o.strip()
    ]
    rate_limit_per_minute: int = int(os.getenv("RATE_LIMIT_PER_MINUTE", "240"))
    retain_face_images: bool = False  # Hard-enforced default: zero facial-image retention
    max_upload_bytes: int = int(os.getenv("MAX_UPLOAD_MB", "25")) * 1024 * 1024
    onnx_model_path: str = os.getenv(
        "EXPRESSION_ONNX_MODEL_PATH",
        str(BASE_DIR / "models" / "emotion-ferplus-8.onnx"),
    )

    @property
    def secret_key(self) -> str:
        if self._env_secret:
            return self._env_secret
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        key_file = DATA_DIR / ".local_secret_key"
        if key_file.exists():
            return key_file.read_text(encoding="utf-8").strip()
        generated = secrets.token_urlsafe(32)
        key_file.write_text(generated, encoding="utf-8")
        return generated


settings = Settings()
DATA_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
