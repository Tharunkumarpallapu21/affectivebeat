"""Catalog browsing (songs, genres, artists) and secure user-uploaded audio playback routes."""

from __future__ import annotations

import secrets
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from ..config import UPLOAD_DIR, settings
from ..database import get_db
from ..engine.constants import EXPRESSIONS
from ..models import Artist, ExpressionCompatibility, Genre, Song, User
from ..schemas import SongResponse
from ..security import get_current_user, get_current_user_header_or_query

router = APIRouter(prefix="/api/catalog", tags=["catalog"])

ALLOWED_AUDIO_EXTS = {".mp3", ".wav", ".ogg", ".m4a", ".flac", ".webm"}
ALLOWED_AUDIO_MIME_PREFIXES = ("audio/", "video/webm", "application/ogg", "application/octet-stream")
UPLOAD_CHUNK_BYTES = 1024 * 256  # 256 KB streaming chunks


def _looks_like_audio(head: bytes, ext: str) -> bool:
    """Verify magic bytes match a supported audio container so renamed non-audio files are rejected."""
    if len(head) < 4:
        return False
    if ext == ".wav":
        return head.startswith(b"RIFF") and b"WAVE" in head[:16]
    if ext == ".ogg":
        return head.startswith(b"OggS")
    if ext == ".flac":
        return head.startswith(b"fLaC")
    if ext == ".mp3":
        return head.startswith(b"ID3") or (head[0] == 0xFF and (head[1] & 0xE0) == 0xE0)
    if ext == ".m4a":
        return b"ftyp" in head[:16]
    if ext == ".webm":
        return head.startswith(b"\x1a\x45\xdf\xa3")
    return False


def serialize_song(song: Song) -> SongResponse:
    compat = {c.expression: float(c.score) for c in song.compatibilities}
    for e in EXPRESSIONS:
        compat.setdefault(e, 0.0)
    return SongResponse(
        id=song.id,
        catalog_index=song.catalog_index,
        title=song.title,
        artist_name=song.artist.name,
        genre_id=song.genre.id,
        genre_name=song.genre.name,
        genre_color=song.genre.color_hex,
        primary_expression=song.primary_expression,
        duration_sec=song.duration_sec,
        tempo_bpm=song.tempo_bpm,
        key_signature=song.key_signature,
        audio_source=song.audio_source,
        audio_url=song.audio_url,
        license_label=song.license_label,
        compatibility=compat,
    )


@router.get("/genres")
def list_genres(db: Session = Depends(get_db)):
    rows = db.scalars(select(Genre).order_by(Genre.id)).all()
    return [
        {"id": g.id, "name": g.name, "description": g.description, "color_hex": g.color_hex}
        for g in rows
    ]


@router.get("/artists")
def list_artists(db: Session = Depends(get_db)):
    rows = db.scalars(select(Artist).order_by(Artist.name)).all()
    return [
        {"id": a.id, "name": a.name, "country": a.country, "license_note": a.license_note}
        for a in rows
    ]


@router.get("/songs", response_model=list[SongResponse])
def list_songs(
    expression: str | None = Query(default=None),
    genre_id: int | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=60, ge=1, le=350),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Song)
        .options(joinedload(Song.artist), joinedload(Song.genre), joinedload(Song.compatibilities))
        .order_by(Song.catalog_index)
    )
    if expression and expression in EXPRESSIONS:
        stmt = stmt.where(Song.primary_expression == expression)
    if genre_id is not None:
        stmt = stmt.where(Song.genre_id == genre_id)
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(Song.title.ilike(pattern))
    stmt = stmt.offset(offset).limit(limit)
    rows = db.scalars(stmt).unique().all()
    return [serialize_song(s) for s in rows]


@router.get("/songs/{song_id}", response_model=SongResponse)
def get_song(song_id: int, db: Session = Depends(get_db)):
    song = db.scalar(
        select(Song)
        .options(joinedload(Song.artist), joinedload(Song.genre), joinedload(Song.compatibilities))
        .where(Song.id == song_id)
    )
    if song is None:
        raise HTTPException(status_code=404, detail="Song not found")
    return serialize_song(song)


@router.post("/songs/upload", response_model=SongResponse)
async def upload_audio_track(
    file: UploadFile = File(...),
    title: str = Form(...),
    artist_name: str = Form("User Upload"),
    genre_id: int = Form(...),
    primary_expression: str = Form("neutral"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Upload a user-owned audio file using bounded chunked streaming and magic-byte validation."""
    expr = primary_expression.strip().lower()
    if expr not in EXPRESSIONS:
        raise HTTPException(status_code=400, detail=f"primary_expression must be one of {EXPRESSIONS}")
    genre = db.get(Genre, genre_id)
    if genre is None:
        raise HTTPException(status_code=404, detail="Genre not found")

    orig_name = file.filename or "track.mp3"
    ext = Path(orig_name).suffix.lower()
    if ext not in ALLOWED_AUDIO_EXTS:
        raise HTTPException(status_code=400, detail=f"Unsupported audio format '{ext}'. Allowed: {sorted(ALLOWED_AUDIO_EXTS)}")

    content_type = (file.content_type or "").lower()
    if content_type and not any(content_type.startswith(p) for p in ALLOWED_AUDIO_MIME_PREFIXES):
        raise HTTPException(status_code=400, detail=f"Unsupported audio MIME type '{content_type}'.")

    safe_name = f"u{user.id}_{secrets.token_hex(8)}{ext}"
    dest = (UPLOAD_DIR / safe_name).resolve()
    total_bytes = 0
    first_chunk = b""

    try:
        with dest.open("wb") as out:
            while True:
                chunk = await file.read(UPLOAD_CHUNK_BYTES)
                if not chunk:
                    break
                if not first_chunk:
                    first_chunk = chunk[:32]
                    if not _looks_like_audio(first_chunk, ext):
                        raise HTTPException(
                            status_code=400,
                            detail=f"File contents do not match a valid {ext} audio header.",
                        )
                total_bytes += len(chunk)
                if total_bytes > settings.max_upload_bytes:
                    raise HTTPException(status_code=413, detail="File exceeds maximum allowed upload size.")
                out.write(chunk)
    except HTTPException:
        dest.unlink(missing_ok=True)
        raise
    except Exception:
        dest.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="Failed to store uploaded audio file.")

    if total_bytes == 0:
        dest.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    artist = db.scalar(select(Artist).where(Artist.name == artist_name.strip()))
    if artist is None:
        artist = Artist(name=artist_name.strip(), country="Local Upload", license_note="User-provided audio")
        db.add(artist)
        db.flush()

    max_idx = db.scalar(select(Song.catalog_index).order_by(Song.catalog_index.desc()).limit(1))
    next_idx = (max_idx + 1) if max_idx is not None else 0

    song = Song(
        catalog_index=next_idx,
        title=title.strip()[:190],
        artist_id=artist.id,
        genre_id=genre.id,
        primary_expression=expr,
        duration_sec=180,
        tempo_bpm=108,
        key_signature="C major",
        audio_source="user_upload",
        audio_url=f"/api/catalog/audio/{safe_name}",
        license_label=f"Uploaded by {user.username}",
    )
    db.add(song)
    db.flush()
    for e in EXPRESSIONS:
        db.add(ExpressionCompatibility(song_id=song.id, expression=e, score=1.0 if e == expr else 0.0))
    db.commit()

    # Invalidate cached recommendation catalog matrix
    from .recommend import invalidate_catalog_cache
    invalidate_catalog_cache()

    loaded = db.scalar(
        select(Song)
        .options(joinedload(Song.artist), joinedload(Song.genre), joinedload(Song.compatibilities))
        .where(Song.id == song.id)
    )
    assert loaded is not None
    return serialize_song(loaded)


@router.get("/audio/{filename}")
def stream_uploaded_audio(
    filename: str,
    user: User = Depends(get_current_user_header_or_query),
):
    """Stream uploaded audio strictly to its authenticated owner (prevents unauthorized access & traversal)."""
    if "/" in filename or "\\" in filename or ".." in filename:
        raise HTTPException(status_code=400, detail="Invalid filename")
    expected_prefix = f"u{user.id}_"
    if not filename.startswith(expected_prefix):
        raise HTTPException(status_code=403, detail="You do not have permission to access this audio file.")
    path = (UPLOAD_DIR / filename).resolve()
    if path.parent != UPLOAD_DIR.resolve() or not path.exists():
        raise HTTPException(status_code=404, detail="Audio file not found")
    return FileResponse(path)
