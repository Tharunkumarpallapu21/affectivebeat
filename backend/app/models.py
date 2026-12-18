"""All 13 required relational tables with PK/FK, constraints, and indexes.

Compatible with both SQLite (local zero-config dev) and PostgreSQL / Supabase.
Tables:
1. users
2. user_preferences
3. genres
4. artists
5. songs
6. expression_compatibility
7. playlists
8. playlist_tracks
9. listening_history
10. recommendation_logs
11. user_feedback
12. experimental_sessions
13. experimental_results
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    username: Mapped[str] = mapped_column(String(120), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(512), nullable=False)
    is_guest: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    camera_consent: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    # Default policy parameters per user
    pref_beta: Mapped[float] = mapped_column(Float, default=0.35, nullable=False)
    pref_tau: Mapped[float] = mapped_column(Float, default=0.50, nullable=False)
    pref_horizon: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    pref_lambda: Mapped[float] = mapped_column(Float, default=0.65, nullable=False)
    pref_eta: Mapped[float] = mapped_column(Float, default=0.15, nullable=False)
    pref_policy: Mapped[str] = mapped_column(String(32), default="gated", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    preferences: Mapped[list[UserPreference]] = relationship(back_populates="user", cascade="all, delete-orphan")
    playlists: Mapped[list[Playlist]] = relationship(back_populates="user", cascade="all, delete-orphan")
    history: Mapped[list[ListeningHistory]] = relationship(back_populates="user", cascade="all, delete-orphan")
    rec_logs: Mapped[list[RecommendationLog]] = relationship(back_populates="user", cascade="all, delete-orphan")
    feedback: Mapped[list[UserFeedback]] = relationship(back_populates="user", cascade="all, delete-orphan")

    __table_args__ = (
        CheckConstraint("pref_beta >= 0.0 AND pref_beta <= 1.0", name="ck_user_beta"),
        CheckConstraint("pref_tau >= 0.0 AND pref_tau <= 1.0", name="ck_user_tau"),
        CheckConstraint("pref_horizon >= 0", name="ck_user_horizon"),
        CheckConstraint("pref_lambda >= 0.0 AND pref_lambda <= 1.0", name="ck_user_lambda"),
        CheckConstraint("pref_eta >= 0.0 AND pref_eta <= 1.0", name="ck_user_eta"),
    )


class Genre(Base):
    __tablename__ = "genres"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    color_hex: Mapped[str] = mapped_column(String(16), default="#6366f1", nullable=False)


class Artist(Base):
    __tablename__ = "artists"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(160), unique=True, nullable=False, index=True)
    country: Mapped[str] = mapped_column(String(80), default="Independent", nullable=False)
    license_note: Mapped[str] = mapped_column(String(255), default="Synthesized CC0 Local Audio", nullable=False)


class Song(Base):
    __tablename__ = "songs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    catalog_index: Mapped[int] = mapped_column(Integer, unique=True, nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    artist_id: Mapped[int] = mapped_column(ForeignKey("artists.id", ondelete="RESTRICT"), nullable=False, index=True)
    genre_id: Mapped[int] = mapped_column(ForeignKey("genres.id", ondelete="RESTRICT"), nullable=False, index=True)
    primary_expression: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    duration_sec: Mapped[int] = mapped_column(Integer, default=120, nullable=False)
    tempo_bpm: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
    key_signature: Mapped[str] = mapped_column(String(16), default="C major", nullable=False)
    audio_source: Mapped[str] = mapped_column(String(32), default="webaudio_synth", nullable=False)
    audio_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    license_label: Mapped[str] = mapped_column(String(160), default="Local Web Audio Synthesis (CC0)", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    artist: Mapped[Artist] = relationship()
    genre: Mapped[Genre] = relationship()
    compatibilities: Mapped[list[ExpressionCompatibility]] = relationship(
        back_populates="song", cascade="all, delete-orphan"
    )

    __table_args__ = (
        CheckConstraint(
            "primary_expression IN ('happy','sad','angry','neutral','surprised')",
            name="ck_song_primary_expr",
        ),
        CheckConstraint("duration_sec > 0", name="ck_song_duration_pos"),
        Index("ix_songs_genre_expr", "genre_id", "primary_expression"),
    )


class ExpressionCompatibility(Base):
    __tablename__ = "expression_compatibility"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    song_id: Mapped[int] = mapped_column(ForeignKey("songs.id", ondelete="CASCADE"), nullable=False, index=True)
    expression: Mapped[str] = mapped_column(String(32), nullable=False)
    score: Mapped[float] = mapped_column(Float, nullable=False)

    song: Mapped[Song] = relationship(back_populates="compatibilities")

    __table_args__ = (
        UniqueConstraint("song_id", "expression", name="uq_song_expression"),
        CheckConstraint("expression IN ('happy','sad','angry','neutral','surprised')", name="ck_compat_expr"),
        CheckConstraint("score >= 0.0 AND score <= 1.0", name="ck_compat_score"),
        Index("ix_compat_expr_score", "expression", "score"),
    )


class UserPreference(Base):
    """Stores separated initial (fixed baseline) and learned genre preferences v[g] in [0, 1]."""

    __tablename__ = "user_preferences"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    genre_id: Mapped[int] = mapped_column(ForeignKey("genres.id", ondelete="CASCADE"), nullable=False, index=True)
    initial_value: Mapped[float] = mapped_column(Float, default=0.5, nullable=False)
    learned_value: Mapped[float] = mapped_column(Float, default=0.5, nullable=False)
    update_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)

    user: Mapped[User] = relationship(back_populates="preferences")
    genre: Mapped[Genre] = relationship()

    __table_args__ = (
        UniqueConstraint("user_id", "genre_id", name="uq_user_genre_pref"),
        CheckConstraint("initial_value >= 0.0 AND initial_value <= 1.0", name="ck_pref_init"),
        CheckConstraint("learned_value >= 0.0 AND learned_value <= 1.0", name="ck_pref_learned"),
    )


class Playlist(Base):
    __tablename__ = "playlists"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    kind: Mapped[str] = mapped_column(String(32), default="custom", nullable=False)  # custom, favourites, expression, genre
    tag: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    user: Mapped[User] = relationship(back_populates="playlists")
    items: Mapped[list[PlaylistTrack]] = relationship(back_populates="playlist", cascade="all, delete-orphan")


class PlaylistTrack(Base):
    __tablename__ = "playlist_tracks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    playlist_id: Mapped[int] = mapped_column(ForeignKey("playlists.id", ondelete="CASCADE"), nullable=False, index=True)
    song_id: Mapped[int] = mapped_column(ForeignKey("songs.id", ondelete="CASCADE"), nullable=False, index=True)
    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    added_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    playlist: Mapped[Playlist] = relationship(back_populates="items")
    song: Mapped[Song] = relationship()

    __table_args__ = (
        UniqueConstraint("playlist_id", "song_id", name="uq_playlist_song"),
    )


class ListeningHistory(Base):
    __tablename__ = "listening_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    song_id: Mapped[int] = mapped_column(ForeignKey("songs.id", ondelete="CASCADE"), nullable=False, index=True)
    listened_sec: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    context_expression: Mapped[str | None] = mapped_column(String(32), nullable=True)
    source: Mapped[str] = mapped_column(String(32), default="player", nullable=False)
    played_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False, index=True)

    user: Mapped[User] = relationship(back_populates="history")
    song: Mapped[Song] = relationship()


class RecommendationLog(Base):
    """Logs acceptance/rejection decisions, state age, policy, and ranked track IDs — NO face images."""

    __tablename__ = "recommendation_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    session_key: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    step_index: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    policy: Mapped[str] = mapped_column(String(32), nullable=False)
    input_source: Mapped[str] = mapped_column(String(32), default="synthetic", nullable=False)  # synthetic, camera, manual, missing
    accepted: Mapped[bool] = mapped_column(Boolean, nullable=False)
    is_fallback: Mapped[bool] = mapped_column(Boolean, nullable=False)
    is_override: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    state_age: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    max_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    raw_probs_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    context_probs_json: Mapped[dict] = mapped_column(JSON, nullable=False)
    recommended_song_ids: Mapped[list] = mapped_column(JSON, nullable=False)
    latency_ms: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    reason: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False, index=True)

    user: Mapped[User] = relationship(back_populates="rec_logs")


class UserFeedback(Base):
    """Voluntary explicit ratings only (r in [0, 1]) used for Eq. (3). Never logs skips as dislikes."""

    __tablename__ = "user_feedback"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    song_id: Mapped[int] = mapped_column(ForeignKey("songs.id", ondelete="CASCADE"), nullable=False, index=True)
    genre_id: Mapped[int] = mapped_column(ForeignKey("genres.id", ondelete="CASCADE"), nullable=False, index=True)
    rating: Mapped[float] = mapped_column(Float, nullable=False)
    feedback_type: Mapped[str] = mapped_column(String(24), nullable=False)  # like, dislike, explicit_rating
    prev_pref_value: Mapped[float] = mapped_column(Float, nullable=False)
    new_pref_value: Mapped[float] = mapped_column(Float, nullable=False)
    eta: Mapped[float] = mapped_column(Float, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False, index=True)

    user: Mapped[User] = relationship(back_populates="feedback")
    song: Mapped[Song] = relationship()
    genre: Mapped[Genre] = relationship()

    __table_args__ = (
        CheckConstraint("rating >= 0.0 AND rating <= 1.0", name="ck_feedback_rating"),
        CheckConstraint("feedback_type IN ('like','dislike','explicit_rating')", name="ck_feedback_type"),
    )


class ExperimentalSession(Base):
    __tablename__ = "experimental_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    study_name: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    evidence_type: Mapped[str] = mapped_column(String(40), default="SYNTHETIC_SIMULATION", nullable=False)
    seed: Mapped[int] = mapped_column(Integer, nullable=False)
    n_sessions: Mapped[int] = mapped_column(Integer, nullable=False)
    n_steps: Mapped[int] = mapped_column(Integer, nullable=False)
    params_json: Mapped[dict] = mapped_column(JSON, nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    results: Mapped[list[ExperimentalResult]] = relationship(back_populates="session", cascade="all, delete-orphan")


class ExperimentalResult(Base):
    __tablename__ = "experimental_results"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(
        ForeignKey("experimental_sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    condition: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    policy: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    ndcg: Mapped[float] = mapped_column(Float, nullable=False)
    match_pct: Mapped[float] = mapped_column(Float, nullable=False)
    regret: Mapped[float] = mapped_column(Float, nullable=False)
    churn_pct: Mapped[float] = mapped_column(Float, nullable=False)
    fallback_pct: Mapped[float] = mapped_column(Float, nullable=False)
    recovery_delay_steps: Mapped[float | None] = mapped_column(Float, nullable=True)
    latency_mean_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    extra_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    session: Mapped[ExperimentalSession] = relationship(back_populates="results")
