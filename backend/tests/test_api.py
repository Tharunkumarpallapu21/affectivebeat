"""FastAPI integration tests covering auth, DB seeding, playlists, feedback Eq.(3), vision, and deletion."""

from __future__ import annotations

from fastapi.testclient import TestClient

from backend.app.main import app


def _register_or_guest(client: TestClient) -> dict:
    r = client.post("/api/auth/guest")
    assert r.status_code == 200
    return r.json()


def test_health_and_catalog():
    with TestClient(app) as client:
        h = client.get("/api/health")
        assert h.status_code == 200
        assert h.json()["retain_face_images"] is False
        assert h.json()["camera_default"] == "off"

        genres = client.get("/api/catalog/genres")
        assert genres.status_code == 200 and len(genres.json()) == 6

        songs = client.get("/api/catalog/songs?limit=350")
        assert songs.status_code == 200 and len(songs.json()) == 300


def test_auth_lifecycle_and_delete():
    with TestClient(app) as client:
        email = "pytest-user-991@example.com"
        reg = client.post("/api/auth/register", json={"email": email, "username": "PyTest", "password": "secretpassword"})
        assert reg.status_code == 201
        token = reg.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        me = client.get("/api/auth/me", headers=headers)
        assert me.status_code == 200 and me.json()["email"] == email

        # Update settings
        upd = client.patch("/api/auth/me", headers=headers, json={"pref_tau": 0.60, "camera_consent": True})
        assert upd.status_code == 200 and upd.json()["pref_tau"] == 0.60

        # Delete account and confirm token is invalidated
        d = client.delete("/api/auth/me", headers=headers)
        assert d.status_code == 200 and d.json()["deleted"] is True
        me_after = client.get("/api/auth/me", headers=headers)
        assert me_after.status_code == 401


def test_recommend_step_fallback_override_and_feedback():
    with TestClient(app) as client:
        auth = _register_or_guest(client)
        headers = {"Authorization": f"Bearer {auth['access_token']}"}
        client.post("/api/recommend/reset?session_key=itest", headers=headers)

        # Valid happy observation
        r1 = client.post("/api/recommend/step", headers=headers, json={
            "session_key": "itest",
            "policy": "gated",
            "probs": {"happy": 0.85, "sad": 0.04, "angry": 0.03, "neutral": 0.05, "surprised": 0.03},
            "available": True,
            "simulated_target": "happy",
        })
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["accepted"] is True and d1["state_age"] == 0 and len(d1["recommendations"]) == 5
        assert d1["recommendations"][0]["song"]["primary_expression"] == "happy"

        # 4 missing steps -> fallback after H=3
        last = None
        for _ in range(4):
            last = client.post("/api/recommend/step", headers=headers, json={
                "session_key": "itest", "policy": "gated", "available": False, "input_source": "missing",
            }).json()
        assert last["is_fallback"] is True and last["state_age"] == 4

        # Manual override takes immediate precedence
        ov = client.post("/api/recommend/step", headers=headers, json={
            "session_key": "itest", "policy": "gated", "available": False, "override_expression": "sad",
        }).json()
        assert ov["is_override"] is True and ov["recommendations"][0]["song"]["primary_expression"] == "sad"

        # Voluntary feedback updates preference via Eq. (3)
        song_id = ov["recommendations"][0]["song"]["id"]
        fb = client.post("/api/recommend/feedback", headers=headers, json={
            "song_id": song_id, "rating": 1.0, "feedback_type": "like", "eta": 0.20,
        })
        assert fb.status_code == 200
        assert fb.json()["new_pref_value"] > fb.json()["prev_pref_value"]

        # Logs recorded
        logs = client.get("/api/recommend/logs?session_key=itest", headers=headers)
        assert logs.status_code == 200 and len(logs.json()) >= 6

        # Cleanup guest account
        client.delete("/api/auth/me", headers=headers)


def test_playlists_favourites_history_and_experiments():
    with TestClient(app) as client:
        auth = _register_or_guest(client)
        headers = {"Authorization": f"Bearer {auth['access_token']}"}
        song_id = client.get("/api/catalog/songs?limit=1").json()[0]["id"]

        # Create playlist & add track
        pl = client.post("/api/playlists", headers=headers, json={"name": "Study Mix", "kind": "custom"})
        assert pl.status_code == 201
        pl_id = pl.json()["id"]
        assert client.post(f"/api/playlists/{pl_id}/tracks", headers=headers, json={"song_id": song_id}).status_code == 200

        # Toggle favourite
        fav = client.post(f"/api/favourites/{song_id}", headers=headers)
        assert fav.status_code == 200 and fav.json()["is_favourite"] is True
        assert len(client.get("/api/favourites", headers=headers).json()) == 1

        # Record listening history
        assert client.post("/api/history", headers=headers, json={"song_id": song_id, "listened_sec": 45}).status_code == 201
        assert len(client.get("/api/history", headers=headers).json()) == 1

        # Experiments endpoints
        summ = client.get("/api/experiments/summary")
        assert summ.status_code == 200 and summ.json()["evidence_type"] == "SYNTHETIC_SIMULATION"
        plot = client.get("/api/experiments/artifacts/churn_comparison.png")
        assert plot.status_code == 200

        # Vision status honestly reports zero retention
        vs = client.get("/api/vision/status")
        assert vs.status_code == 200 and vs.json()["retain_face_images"] is False

        client.delete("/api/auth/me", headers=headers)
