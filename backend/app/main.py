"""Main FastAPI application entrypoint with CORS, rate limiting, structured logging, and DB seeding."""

from __future__ import annotations

import logging
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .api import auth, catalog, experiments, playlists, recommend, vision
from .config import settings
from .database import SessionLocal, init_db
from .seed import seed_database

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("emotion_music_api")

# Simple in-memory sliding-window rate limiter per client IP with stale-IP pruning
_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
_LAST_RATE_PRUNE = 0.0


@asynccontextmanager
async def lifespan(_app: FastAPI):
    logger.info("Initializing database schema and seeding catalog...")
    init_db()
    with SessionLocal() as db:
        seed_database(db)
    logger.info("Application startup complete. Camera default: OFF. Image retention: FALSE.")
    yield


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description=(
        "Full-stack IEEE research implementation for Facial Emotion-Driven Intelligent Music Player "
        "with Personalized Song Recommendations. Enforces zero facial-image retention, confidence "
        "gating, temporal smoothing, abstention on excluded classes, and voluntary-only feedback."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next) -> Response:
    global _LAST_RATE_PRUNE
    start = time.perf_counter()
    client_ip = request.client.host if request.client else "unknown"
    now = time.time()

    # Periodically evict stale IP buckets so memory stays bounded
    if now - _LAST_RATE_PRUNE > 120.0 or len(_RATE_BUCKETS) > 2000:
        stale_ips = [ip for ip, dq in _RATE_BUCKETS.items() if not dq or now - dq[-1] > 60.0]
        for ip in stale_ips:
            _RATE_BUCKETS.pop(ip, None)
        _LAST_RATE_PRUNE = now

    # Exempt static artifact fetches / health from strict throttling
    if request.url.path.startswith("/api/") and not request.url.path.startswith("/api/experiments/artifacts/"):
        bucket = _RATE_BUCKETS[client_ip]
        while bucket and now - bucket[0] > 60.0:
            bucket.popleft()
        if len(bucket) >= settings.rate_limit_per_minute:
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Please retry shortly."},
            )
        bucket.append(now)

    try:
        response = await call_next(request)
    except Exception:
        logger.exception("Unhandled error processing %s %s", request.method, request.url.path)
        return JSONResponse(status_code=500, content={"detail": "Internal server error"})

    elapsed_ms = (time.perf_counter() - start) * 1000.0
    response.headers["X-Process-Time-Ms"] = f"{elapsed_ms:.2f}"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "service": settings.app_name,
        "camera_default": "off",
        "retain_face_images": False,
        "disclaimer": (
            "Facial expressions are treated as imperfect contextual cues only — "
            "not psychological diagnoses or identity recognition."
        ),
    }


app.include_router(auth.router)
app.include_router(catalog.router)
app.include_router(recommend.router)
app.include_router(playlists.router)
app.include_router(vision.router)
app.include_router(experiments.router)
