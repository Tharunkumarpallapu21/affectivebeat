"""Pydantic request/response schemas for all FastAPI endpoints."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

PolicyLiteral = Literal["history", "hard", "frame", "smooth", "gated"]
ExpressionLiteral = Literal["happy", "sad", "angry", "neutral", "surprised"]


# --- Auth ---
class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=4, max_length=255)
    username: str = Field(..., min_length=2, max_length=120)
    password: str = Field(..., min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=4, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)


class UserSettingsUpdate(BaseModel):
    username: str | None = Field(default=None, min_length=2, max_length=120)
    camera_consent: bool | None = None
    pref_beta: float | None = Field(default=None, ge=0.0, le=1.0)
    pref_tau: float | None = Field(default=None, ge=0.0, le=1.0)
    pref_horizon: int | None = Field(default=None, ge=0, le=50)
    pref_lambda: float | None = Field(default=None, ge=0.0, le=1.0)
    pref_eta: float | None = Field(default=None, ge=0.0, le=1.0)
    pref_policy: PolicyLiteral | None = None


class UserResponse(BaseModel):
    id: int
    email: str
    username: str
    is_guest: bool
    camera_consent: bool
    pref_beta: float
    pref_tau: float
    pref_horizon: int
    pref_lambda: float
    pref_eta: float
    pref_policy: str
    created_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


# --- Preferences ---
class GenrePreferenceItem(BaseModel):
    genre_id: int
    genre_name: str
    color_hex: str
    initial_value: float
    learned_value: float
    update_count: int


class PreferenceUpdateRequest(BaseModel):
    genre_id: int
    initial_value: float = Field(..., ge=0.0, le=1.0)
    reset_learned: bool = False


# --- Catalog ---
class SongResponse(BaseModel):
    id: int
    catalog_index: int
    title: str
    artist_name: str
    genre_id: int
    genre_name: str
    genre_color: str
    primary_expression: str
    duration_sec: int
    tempo_bpm: int
    key_signature: str
    audio_source: str
    audio_url: str | None
    license_label: str
    compatibility: dict[str, float]


# --- Recommendation & Policy ---
class RecommendStepRequest(BaseModel):
    session_key: str = Field(default="default", max_length=64)
    policy: PolicyLiteral = "gated"
    beta: float = Field(default=0.35, ge=0.0, le=1.0)
    tau: float = Field(default=0.50, ge=0.0, le=1.0)
    horizon: int = Field(default=3, ge=0, le=50)
    lam: float = Field(default=0.65, ge=0.0, le=1.0)
    top_k: int = Field(default=5, ge=1, le=20)
    input_source: Literal["synthetic", "camera", "manual", "missing"] = "synthetic"
    probs: dict[str, float] | None = None
    available: bool = True
    abstain_reason: str | None = None
    override_expression: ExpressionLiteral | None = None
    override_preference_only: bool = False
    genre_filter_ids: list[int] | None = None
    # Optional synthetic target label for live oracle utility calculation in demo/research mode
    simulated_target: ExpressionLiteral | None = None


class RankedSongItem(BaseModel):
    rank: int
    song: SongResponse
    score: float
    context_component: float
    preference_component: float
    reason: str


class RecommendStepResponse(BaseModel):
    session_key: str
    step_index: int
    policy: str
    accepted: bool
    is_fallback: bool
    is_override: bool
    state_age: int
    horizon: int
    max_confidence: float | None
    status_label: str
    reason: str
    raw_probs: dict[str, float] | None
    context_probs: dict[str, float]
    recommendations: list[RankedSongItem]
    latency_ms: float
    oracle_ndcg5: float | None = None
    oracle_top1_match: bool | None = None


class FeedbackRequest(BaseModel):
    song_id: int
    rating: float = Field(..., ge=0.0, le=1.0)
    feedback_type: Literal["like", "dislike", "explicit_rating"] = "explicit_rating"
    eta: float | None = Field(default=None, ge=0.0, le=1.0)


class FeedbackResponse(BaseModel):
    id: int
    song_id: int
    genre_id: int
    genre_name: str
    rating: float
    feedback_type: str
    prev_pref_value: float
    new_pref_value: float
    eta: float


# --- Playlists & History ---
class PlaylistCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    description: str = Field(default="", max_length=500)
    kind: Literal["custom", "favourites", "expression", "genre"] = "custom"
    tag: str | None = None


class PlaylistTrackAddRequest(BaseModel):
    song_id: int


class HistoryRecordRequest(BaseModel):
    song_id: int
    listened_sec: int = Field(default=0, ge=0)
    context_expression: str | None = None
    source: str = Field(default="player", max_length=32)


# --- Vision ---
class VisionStatusResponse(BaseModel):
    opencv_available: bool
    face_detector_ready: bool
    onnx_runtime_available: bool
    expression_model_loaded: bool
    expression_model_name: str | None
    expression_model_path: str
    target_expressions: list[str]
    excluded_expressions: list[str]
    retain_face_images: bool
    honesty_notice: str


class VisionAnalyzeResponse(BaseModel):
    status: Literal["ok", "missing_face", "multi_face", "low_light", "abstained_excluded", "no_model_loaded", "error"]
    face_count: int
    brightness_mean: float
    boxes: list[dict[str, int]]
    raw_label: str | None
    available: bool
    probs: dict[str, float] | None
    max_confidence: float | None
    abstain_reason: str | None
    inference_ms: float
    model_used: str | None
    evidence_type: str = "REAL_CAMERA_FRAME"
    privacy_note: str = "Frame processed strictly in memory and discarded immediately. Zero image retention."
    extra_meta: dict[str, Any] = Field(default_factory=dict)
