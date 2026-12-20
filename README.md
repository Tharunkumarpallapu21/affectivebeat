# AffectiveBeat — Privacy-First Facial Emotion Music Player

**Live Demo:** [affectivebeat.netlify.app](https://affectivebeat.netlify.app) • **Backend API:** [affectivebeat-backend.onrender.com](https://affectivebeat-backend.onrender.com) • **Research Evidence:** [docs/IEEE_RESEARCH_EVIDENCE.md](docs/IEEE_RESEARCH_EVIDENCE.md)

![React](https://img.shields.io/badge/React_18-TypeScript-61DAFB?style=flat&logo=react&logoColor=black)
![FastAPI](https://img.shields.io/badge/FastAPI-Python_3.11+-009688?style=flat&logo=fastapi&logoColor=white)
![SQLAlchemy](https://img.shields.io/badge/SQLite%2FPostgreSQL-SQLAlchemy_2.0-336791?style=flat&logo=postgresql&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-Vite_6-38B2AC?style=flat&logo=tailwind-css&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat&logo=docker&logoColor=white)
![On-Device AI](https://img.shields.io/badge/Vision-On--Device_face--api-FF6F00?style=flat)

On-device facial expression music player built around the IEEE manuscript *"Facial Emotion-Driven Intelligent Music Player with Personalized Song Recommendations"*.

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
