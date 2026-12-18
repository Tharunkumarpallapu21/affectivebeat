# AffectiveBeat

On-device facial expression music player built around the IEEE manuscript *"Facial Emotion-Driven Intelligent Music Player with Personalized Song Recommendations"* (`Vasu_IEEE_Music_Research.docx`).

## Overview

AffectiveBeat reads facial expression cues directly in your browser using `@vladmandic/face-api` (`TinyFaceDetector` + `FaceExpressionNet`), applies confidence gating and temporal smoothing (Eq. 1) on the backend, ranks music from a 300-track catalog (Eq. 2), and adapts genre preferences only from explicit thumbs up/down feedback (Eq. 3).

- **Local Audio & Synth Playback:** Real-time polyphonic Web Audio API synthesis routed through an `AnalyserNode` for the live waveform visualizer, plus private HTML5 playback for uploaded `.mp3`, `.wav`, `.ogg`, `.m4a`, `.flac`, and `.webm` tracks.
- **Persistent Dark / Light Theme:** Defaults to calming Dark Mode (`#0B0C10`) with a Light Mode toggle persisted in `localStorage` and low-arousal mood accents (`800ms ease`).
- **12 Consumer + Research Pages:** Landing, Auth/Guest, Dashboard, Live Camera, Recommendations, Music Player, Playlists, Listening History, Favourites, Session Telemetry (`/analytics`), IEEE Benchmarks (`/experiments`), and Settings & Privacy (`/settings`), plus public `/privacy` and `/terms` pages.

## Privacy First

- **Camera stays on your device:** Webcam frames are processed locally inside your browser using bundled model weights in `frontend/public/models/`. Frames are never uploaded, recorded, or stored on any server.
- **Off by default:** Live capture starts only after explicit consent on `/camera` and stops immediately when you click Stop or leave the page.
- **Excluded-class abstention:** Non-target expressions (`fear`, `disgust`, and server-side `contempt`), low light, missing faces, and multiple faces trigger abstention instead of forced labels.
- **Self-service deletion:** Users can permanently remove their account, preferences, history, playlists, recommendation logs, and uploaded audio files from `/settings` (`DELETE /api/auth/me`).
- **Legal pages:** Available in-app at `/privacy` (Privacy Policy) and `/terms` (Terms of Service).

## Architecture & Tech Stack

| Layer | Technology |
|---|---|
| **Backend API** | Python `3.11+`, FastAPI, Pydantic, SQLAlchemy 2.0 |
| **Database** | SQLite with `WAL` mode & `PRAGMA foreign_keys=ON` (PostgreSQL-compatible via `DATABASE_URL` and `backend/app/schema_postgres.sql`) |
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS, Framer Motion, Recharts, Lucide Icons |
| **On-Device Vision** | `@vladmandic/face-api` (`TinyFaceDetector` + `FaceExpressionNet`, local weights in `frontend/public/models/`) |
| **Audio Engine** | Web Audio API (`AnalyserNode` waveform) + HTML5 `<audio>` for local/uploaded tracks |
| **Security** | Salted `scrypt` password hashing, HMAC-SHA256 tokens, `256 KB` chunked uploads with magic-byte checks, owner-gated audio streaming, per-session filter locks & TTL eviction, sliding-window rate limiting |

## Quick Start

### Windows 11 PowerShell (One Command)

```powershell
.\start.ps1
```

Creates `.venv` if missing, installs backend dependencies, generates benchmark outputs if missing, selects free ports starting at `8000` (backend) and `5173` (frontend), and launches both servers.

### Manual PowerShell Commands

```powershell
# 1. Backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8001

# 2. Frontend (new terminal)
cd frontend
npm install
$env:VITE_API_TARGET = "http://127.0.0.1:8001"
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173` for the app and `http://127.0.0.1:8001/docs` for the FastAPI docs.

### Docker Compose

Copy `.env.example` to `.env`, set a strong random `SECRET_KEY`, and run:

```powershell
copy .env.example .env
docker compose up --build
```

- Frontend (Nginx serving built `dist/` with SPA fallback + `/api` proxy): `http://localhost:5173`
- Backend API (FastAPI + SQLite persisted in `./data`): `http://localhost:8001`
- Healthcheck endpoint: `http://localhost:8001/api/health`

## Deploy Frontend on Vercel + Backend on Render/Railway

1. **Backend (Render / Railway):**
   - Deploy from the repository root using the default `backend` stage in `Dockerfile` (exposes port `8001`, healthcheck `/api/health`).
   - Attach a **persistent disk** mounted at `/app/data` so the SQLite database and uploaded audio files survive restarts.
   - Set environment variables: `SECRET_KEY` (strong random 64-character secret — read by `backend/app/config.py`), `JWT_SECRET` (optional mirror if your platform expects it), `CORS_ORIGINS=https://your-vercel-app.vercel.app`, and `DATABASE_URL=sqlite:///./data/affectivebeat.db` (or a PostgreSQL URL).
2. **Frontend (Vercel):**
   - Before deploying, replace `https://YOUR-BACKEND-DOMAIN.onrender.com` in `frontend/vercel.json` with your real Render or Railway backend URL so `/api/:path*` rewrites reach FastAPI.
   - Import the repo in Vercel and set **Root Directory** to `frontend` (Vite preset; build command `npm run build`, output directory `dist`).
   - `frontend/vercel.json` handles SPA fallback rewrites so direct visits or refreshes on `/privacy`, `/terms`, `/camera`, `/player`, and `/experiments` never 404.

## Verification & IEEE Research

```powershell
# Backend test suite (17 passed)
.\.venv\Scripts\python.exe -m pytest -v

# Regenerate synthetic IEEE benchmarks & PNG plots
.\.venv\Scripts\python.exe experiments\run_benchmarks.py

# Frontend type-check & production build (0 errors)
cd frontend
npx tsc -b && npx vite build
```

For full equation-to-code traceability (Eqs. 1–6), hyperparameter defaults, benchmark tables/plots, security evidence, and remaining human-evaluation steps, see [docs/IEEE_RESEARCH_EVIDENCE.md](docs/IEEE_RESEARCH_EVIDENCE.md).
