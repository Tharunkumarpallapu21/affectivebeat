"""Authentication, user profile, preferences, and full account/data deletion routes."""

from __future__ import annotations

import secrets
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Genre, User, UserPreference
from ..schemas import (
    AuthResponse,
    GenrePreferenceItem,
    LoginRequest,
    PreferenceUpdateRequest,
    RegisterRequest,
    UserResponse,
    UserSettingsUpdate,
)
from ..security import create_access_token, get_current_user, hash_password, verify_password
from ..seed import ensure_user_defaults

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _user_to_response(u: User) -> UserResponse:
    return UserResponse(
        id=u.id,
        email=u.email,
        username=u.username,
        is_guest=u.is_guest,
        camera_consent=u.camera_consent,
        pref_beta=u.pref_beta,
        pref_tau=u.pref_tau,
        pref_horizon=u.pref_horizon,
        pref_lambda=u.pref_lambda,
        pref_eta=u.pref_eta,
        pref_policy=u.pref_policy,
        created_at=u.created_at,
    )


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    existing = db.scalar(select(User).where(User.email == email))
    if existing is not None:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    user = User(
        email=email,
        username=payload.username.strip(),
        password_hash=hash_password(payload.password),
        is_guest=False,
        camera_consent=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    ensure_user_defaults(db, user)
    token = create_access_token(user.id, is_guest=False)
    return AuthResponse(access_token=token, user=_user_to_response(user))


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    ensure_user_defaults(db, user)
    token = create_access_token(user.id, is_guest=user.is_guest)
    return AuthResponse(access_token=token, user=_user_to_response(user))


@router.post("/guest", response_model=AuthResponse)
def guest_session(db: Session = Depends(get_db)):
    suffix = secrets.token_hex(4)
    user = User(
        email=f"guest-{suffix}@local.guest",
        username=f"Guest Listener ({suffix.upper()})",
        password_hash=hash_password(secrets.token_urlsafe(16)),
        is_guest=True,
        camera_consent=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    ensure_user_defaults(db, user)
    token = create_access_token(user.id, is_guest=True)
    return AuthResponse(access_token=token, user=_user_to_response(user))


@router.get("/me", response_model=UserResponse)
def get_me(user: User = Depends(get_current_user)):
    return _user_to_response(user)


@router.patch("/me", response_model=UserResponse)
def update_me(
    payload: UserSettingsUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(user, k, v)
    db.commit()
    db.refresh(user)
    return _user_to_response(user)


@router.get("/preferences", response_model=list[GenrePreferenceItem])
def get_preferences(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ensure_user_defaults(db, user)
    rows = db.execute(
        select(UserPreference, Genre)
        .join(Genre, UserPreference.genre_id == Genre.id)
        .where(UserPreference.user_id == user.id)
        .order_by(Genre.id)
    ).all()
    return [
        GenrePreferenceItem(
            genre_id=g.id,
            genre_name=g.name,
            color_hex=g.color_hex,
            initial_value=p.initial_value,
            learned_value=p.learned_value,
            update_count=p.update_count,
        )
        for p, g in rows
    ]


@router.put("/preferences", response_model=GenrePreferenceItem)
def update_preference(
    payload: PreferenceUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pref = db.scalar(
        select(UserPreference).where(
            UserPreference.user_id == user.id,
            UserPreference.genre_id == payload.genre_id,
        )
    )
    genre = db.get(Genre, payload.genre_id)
    if genre is None:
        raise HTTPException(status_code=404, detail="Genre not found")
    if pref is None:
        pref = UserPreference(
            user_id=user.id,
            genre_id=genre.id,
            initial_value=payload.initial_value,
            learned_value=payload.initial_value,
            update_count=0,
        )
        db.add(pref)
    else:
        pref.initial_value = payload.initial_value
        if payload.reset_learned:
            pref.learned_value = payload.initial_value
            pref.update_count = 0
    db.commit()
    db.refresh(pref)
    return GenrePreferenceItem(
        genre_id=genre.id,
        genre_name=genre.name,
        color_hex=genre.color_hex,
        initial_value=pref.initial_value,
        learned_value=pref.learned_value,
        update_count=pref.update_count,
    )


@router.delete("/me", status_code=status.HTTP_200_OK)
def delete_account(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Full GDPR-style account, uploaded-file, filter-state, and cascading DB deletion."""
    from ..config import UPLOAD_DIR
    from ..models import Song
    from .recommend import clear_user_filter_states, invalidate_catalog_cache

    email = user.email
    uid = user.id
    prefix = f"u{uid}_"

    # Remove uploaded audio Song rows strictly owned by this user
    uploaded_songs = db.scalars(
        select(Song).where(Song.audio_source == "user_upload", Song.audio_url.like(f"/api/catalog/audio/{prefix}%"))
    ).all()
    for s in uploaded_songs:
        db.delete(s)

    # Remove orphaned files on disk
    removed_files = 0
    if UPLOAD_DIR.exists():
        for path in UPLOAD_DIR.glob(f"{prefix}*"):
            if path.is_file():
                path.unlink(missing_ok=True)
                removed_files += 1

    db.delete(user)
    db.commit()

    clear_user_filter_states(uid)
    if uploaded_songs:
        invalidate_catalog_cache()

    return {
        "deleted": True,
        "email": email,
        "removed_upload_files": removed_files,
        "message": "Account, uploaded audio files, and all associated personal data deleted permanently.",
    }
