"""Regression tests for all 7 code-review security, concurrency, cleanup, and upload findings."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import struct
import time
from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient

from backend.app.api.recommend import (
    _FILTER_STATES,
    _FILTER_TTL_SECONDS,
    _STATE_REGISTRY_LOCK,
    _prune_stale_filters_unlocked,
)
from backend.app.config import UPLOAD_DIR, settings
from backend.app.main import app


def _guest(client: TestClient) -> tuple[int, str, dict[str, str]]:
    res = client.post("/api/auth/guest")
    assert res.status_code == 200
    data = res.json()
    token = data["access_token"]
    return int(data["user"]["id"]), token, {"Authorization": f"Bearer {token}"}


def _make_signed_token(payload: dict) -> str:
    h = base64.urlsafe_b64encode(b'{"alg":"HS256","typ":"JWT"}').rstrip(b"=").decode()
    p = base64.urlsafe_b64encode(json.dumps(payload).encode()).rstrip(b"=").decode()
    sig = hmac.new(settings.secret_key.encode(), f"{h}.{p}".encode(), hashlib.sha256).digest()
    s = base64.urlsafe_b64encode(sig).rstrip(b"=").decode()
    return f"{h}.{p}.{s}"


def _minimal_wav_bytes(extra_bytes: int = 128) -> bytes:
    """Create a valid minimal PCM WAV header + silence payload."""
    data_size = extra_bytes
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF", 36 + data_size, b"WAVE",
        b"fmt ", 16, 1, 1, 8000, 8000, 1, 8,
        b"data", data_size,
    )
    return header + (b"\x80" * data_size)


def test_malformed_jwt_tokens_return_401():
    with TestClient(app) as client:
        bad_tokens = [
            "not-a-jwt",
            "!!!.@@@.###",
            _make_signed_token({"sub": "not-an-int", "exp": int(time.time()) + 3600}),
            _make_signed_token({"sub": 1, "exp": "not-a-number"}),
            _make_signed_token({"sub": 1, "exp": int(time.time()) - 10}),
        ]
        # Signed non-JSON payload
        h = base64.urlsafe_b64encode(b'{"alg":"HS256","typ":"JWT"}').rstrip(b"=").decode()
        p = base64.urlsafe_b64encode(b"{bad-json").rstrip(b"=").decode()
        sig = base64.urlsafe_b64encode(
            hmac.new(settings.secret_key.encode(), f"{h}.{p}".encode(), hashlib.sha256).digest()
        ).rstrip(b"=").decode()
        bad_tokens.append(f"{h}.{p}.{sig}")

        for tok in bad_tokens:
            r = client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok}"})
            assert r.status_code == 401, f"Expected 401 for malformed token {tok!r}, got {r.status_code}"


def test_upload_magic_bytes_size_cap_ownership_and_delete_cleanup():
    with TestClient(app) as client:
        uid_a, tok_a, headers_a = _guest(client)
        _uid_b, _tok_b, headers_b = _guest(client)

        # 1. Invalid magic bytes (plain text renamed .mp3) -> 400
        bad = client.post(
            "/api/catalog/songs/upload",
            headers=headers_a,
            data={"title": "Fake", "artist_name": "Test", "genre_id": 1, "primary_expression": "happy"},
            files={"file": ("fake.mp3", b"not real audio bytes at all", "audio/mpeg")},
        )
        assert bad.status_code == 400

        # 2. Chunked upload size cap -> 413
        orig_max = settings.max_upload_bytes
        settings.max_upload_bytes = 512
        try:
            too_big = client.post(
                "/api/catalog/songs/upload",
                headers=headers_a,
                data={"title": "Huge", "artist_name": "Test", "genre_id": 1, "primary_expression": "happy"},
                files={"file": ("huge.wav", _minimal_wav_bytes(1024), "audio/wav")},
            )
            assert too_big.status_code == 413
        finally:
            settings.max_upload_bytes = orig_max

        # 3. Valid WAV upload succeeds
        ok = client.post(
            "/api/catalog/songs/upload",
            headers=headers_a,
            data={"title": "Valid Clip", "artist_name": "Test", "genre_id": 1, "primary_expression": "neutral"},
            files={"file": ("clip.wav", _minimal_wav_bytes(256), "audio/wav")},
        )
        assert ok.status_code == 200
        audio_url = ok.json()["audio_url"]
        filename = audio_url.rsplit("/", 1)[-1]
        assert filename.startswith(f"u{uid_a}_")
        assert (UPLOAD_DIR / filename).exists()

        # 4. Stream auth + ownership checks
        assert client.get(audio_url).status_code == 401
        assert client.get(audio_url, headers=headers_b).status_code == 403
        assert client.get(f"{audio_url}?token={tok_a}").status_code == 200

        # 5. DELETE /api/auth/me removes orphaned file on disk + song row + filter state
        del_res = client.delete("/api/auth/me", headers=headers_a)
        assert del_res.status_code == 200
        assert del_res.json()["removed_upload_files"] >= 1
        assert not (UPLOAD_DIR / filename).exists()

        client.delete("/api/auth/me", headers=headers_b)


def test_concurrent_filter_steps_and_ttl_eviction():
    with TestClient(app) as client:
        uid, _tok, headers = _guest(client)

        def call_step(i: int) -> int:
            r = client.post(
                "/api/recommend/step",
                headers=headers,
                json={
                    "session_key": "race-test",
                    "policy": "gated",
                    "probs": {"happy": 0.8, "sad": 0.05, "angry": 0.05, "neutral": 0.05, "surprised": 0.05},
                    "available": True,
                },
            )
            assert r.status_code == 200
            return int(r.json()["step_index"])

        with ThreadPoolExecutor(max_workers=6) as pool:
            indices = list(pool.map(call_step, range(8)))

        # Strict locking guarantees all 8 step indices are distinct 1..8
        assert sorted(indices) == list(range(1, 9))

        # Verify TTL pruning evicts expired entry
        with _STATE_REGISTRY_LOCK:
            key = (uid, "race-test")
            assert key in _FILTER_STATES
            entry = _FILTER_STATES[key]
            entry.last_used -= _FILTER_TTL_SECONDS + 5.0
            _prune_stale_filters_unlocked(time.monotonic())
            assert key not in _FILTER_STATES

        # Create a fresh entry and ensure DELETE /api/auth/me removes it
        call_step(99)
        with _STATE_REGISTRY_LOCK:
            assert (uid, "race-test") in _FILTER_STATES
        client.delete("/api/auth/me", headers=headers)
        with _STATE_REGISTRY_LOCK:
            assert (uid, "race-test") not in _FILTER_STATES
