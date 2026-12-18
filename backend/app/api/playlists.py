"""Playlists, favourites, and listening history routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session, joinedload

from ..database import get_db
from ..models import ListeningHistory, Playlist, PlaylistTrack, Song, User
from ..schemas import HistoryRecordRequest, PlaylistCreateRequest, PlaylistTrackAddRequest
from ..security import get_current_user
from ..seed import ensure_user_defaults
from .catalog import serialize_song

router = APIRouter(prefix="/api", tags=["playlists_history"])


def _get_or_create_fav(db: Session, user: User) -> Playlist:
    ensure_user_defaults(db, user)
    fav = db.scalar(select(Playlist).where(Playlist.user_id == user.id, Playlist.kind == "favourites"))
    assert fav is not None
    return fav


@router.get("/playlists")
def list_playlists(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ensure_user_defaults(db, user)
    playlists = db.scalars(
        select(Playlist)
        .options(
            joinedload(Playlist.items)
            .joinedload(PlaylistTrack.song)
            .joinedload(Song.artist),
            joinedload(Playlist.items)
            .joinedload(PlaylistTrack.song)
            .joinedload(Song.genre),
            joinedload(Playlist.items)
            .joinedload(PlaylistTrack.song)
            .joinedload(Song.compatibilities),
        )
        .where(Playlist.user_id == user.id)
        .order_by(Playlist.created_at)
    ).unique().all()

    return [
        {
            "id": p.id,
            "name": p.name,
            "description": p.description,
            "kind": p.kind,
            "tag": p.tag,
            "created_at": p.created_at.isoformat(),
            "tracks": [
                serialize_song(item.song)
                for item in sorted(p.items, key=lambda x: (x.position, x.id))
            ],
        }
        for p in playlists
    ]


@router.post("/playlists", status_code=status.HTTP_201_CREATED)
def create_playlist(
    payload: PlaylistCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    p = Playlist(
        user_id=user.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        kind=payload.kind,
        tag=payload.tag,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    return {
        "id": p.id,
        "name": p.name,
        "description": p.description,
        "kind": p.kind,
        "tag": p.tag,
        "created_at": p.created_at.isoformat(),
        "tracks": [],
    }


@router.delete("/playlists/{playlist_id}")
def delete_playlist(
    playlist_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    p = db.scalar(select(Playlist).where(Playlist.id == playlist_id, Playlist.user_id == user.id))
    if p is None:
        raise HTTPException(status_code=404, detail="Playlist not found")
    if p.kind == "favourites":
        raise HTTPException(status_code=400, detail="Default Favourites playlist cannot be deleted")
    db.delete(p)
    db.commit()
    return {"deleted": True, "id": playlist_id}


@router.post("/playlists/{playlist_id}/tracks")
def add_track_to_playlist(
    playlist_id: int,
    payload: PlaylistTrackAddRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    p = db.scalar(select(Playlist).where(Playlist.id == playlist_id, Playlist.user_id == user.id))
    if p is None:
        raise HTTPException(status_code=404, detail="Playlist not found")
    song = db.get(Song, payload.song_id)
    if song is None:
        raise HTTPException(status_code=404, detail="Song not found")
    existing = db.scalar(
        select(PlaylistTrack).where(PlaylistTrack.playlist_id == p.id, PlaylistTrack.song_id == song.id)
    )
    if existing is None:
        pos = len(db.scalars(select(PlaylistTrack).where(PlaylistTrack.playlist_id == p.id)).all())
        db.add(PlaylistTrack(playlist_id=p.id, song_id=song.id, position=pos))
        db.commit()
    return {"added": True, "playlist_id": p.id, "song_id": song.id}


@router.delete("/playlists/{playlist_id}/tracks/{song_id}")
def remove_track_from_playlist(
    playlist_id: int,
    song_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    p = db.scalar(select(Playlist).where(Playlist.id == playlist_id, Playlist.user_id == user.id))
    if p is None:
        raise HTTPException(status_code=404, detail="Playlist not found")
    db.execute(
        delete(PlaylistTrack).where(PlaylistTrack.playlist_id == p.id, PlaylistTrack.song_id == song_id)
    )
    db.commit()
    return {"removed": True}


@router.get("/favourites")
def list_favourites(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    fav = _get_or_create_fav(db, user)
    rows = db.scalars(
        select(PlaylistTrack)
        .options(
            joinedload(PlaylistTrack.song).joinedload(Song.artist),
            joinedload(PlaylistTrack.song).joinedload(Song.genre),
            joinedload(PlaylistTrack.song).joinedload(Song.compatibilities),
        )
        .where(PlaylistTrack.playlist_id == fav.id)
        .order_by(PlaylistTrack.added_at.desc())
    ).unique().all()
    return [serialize_song(r.song) for r in rows]


@router.post("/favourites/{song_id}")
def toggle_favourite(
    song_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    fav = _get_or_create_fav(db, user)
    song = db.get(Song, song_id)
    if song is None:
        raise HTTPException(status_code=404, detail="Song not found")
    existing = db.scalar(
        select(PlaylistTrack).where(PlaylistTrack.playlist_id == fav.id, PlaylistTrack.song_id == song_id)
    )
    if existing is not None:
        db.delete(existing)
        db.commit()
        return {"song_id": song_id, "is_favourite": False}
    db.add(PlaylistTrack(playlist_id=fav.id, song_id=song_id, position=0))
    db.commit()
    return {"song_id": song_id, "is_favourite": True}


@router.get("/history")
def list_history(
    limit: int = Query(default=100, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(ListeningHistory)
        .options(
            joinedload(ListeningHistory.song).joinedload(Song.artist),
            joinedload(ListeningHistory.song).joinedload(Song.genre),
            joinedload(ListeningHistory.song).joinedload(Song.compatibilities),
        )
        .where(ListeningHistory.user_id == user.id)
        .order_by(ListeningHistory.played_at.desc())
        .limit(limit)
    ).unique().all()
    return [
        {
            "id": r.id,
            "song": serialize_song(r.song),
            "listened_sec": r.listened_sec,
            "context_expression": r.context_expression,
            "source": r.source,
            "played_at": r.played_at.isoformat(),
        }
        for r in rows
    ]


@router.post("/history", status_code=status.HTTP_201_CREATED)
def record_history(
    payload: HistoryRecordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    song = db.get(Song, payload.song_id)
    if song is None:
        raise HTTPException(status_code=404, detail="Song not found")
    row = ListeningHistory(
        user_id=user.id,
        song_id=song.id,
        listened_sec=payload.listened_sec,
        context_expression=payload.context_expression,
        source=payload.source,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "recorded": True}


@router.delete("/history")
def clear_history(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.execute(delete(ListeningHistory).where(ListeningHistory.user_id == user.id))
    db.commit()
    return {"cleared": True}
