# IEEE Research Evidence & Manuscript Traceability — AffectiveBeat

**Manuscript Title:** *Facial Emotion-Driven Intelligent Music Player with Personalized Song Recommendations* (`Vasu_IEEE_Music_Research.docx`)  
**Repository Commits Verified:** `250b22a` (frontend polish, dark mode default, favicon), `09503a5` (mobile player overflow fix), `4f030b5` (initial production release, hardened API, Calming Light Bento UI)

> **Evidence Separation Notice:**
> - **SYNTHETIC / SIMULATION EVIDENCE (`SYNTHETIC_SIMULATION`):** All metrics, tables, and Matplotlib PNG figures rendered on `/experiments` (`experiments/outputs/*` and `POST /api/experiments/run-custom`) come from deterministic NumPy simulations. They isolate ranking-policy behavior under known synthetic targets and Dirichlet score corruption, and contain **no real human faces, no webcam accuracy metrics, no commercial audio features, and no listener-satisfaction claims**.
> - **LIVE SYSTEM / API EVIDENCE:** Runtime recommendation logs, acceptance/rejection counts, state age, and ranking-step latency displayed on `/analytics` are queried live from SQLite (`RecommendationLog` / `UserFeedback`). On-device webcam inference uses real `@vladmandic/face-api` weights served locally from `frontend/public/models/` and abstains on missing faces, multi-face frames, low light, and excluded classes (`fear`, `disgust`). No fabricated/random predictions are emitted when camera input is unavailable or when optional server-side ONNX weights (`emotion-ferplus-8.onnx`) are absent.

---

## 1. System Overview & Architecture

AffectiveBeat is a full-stack local-first research application split into a FastAPI + SQLite backend, a React/Vite frontend, on-device browser facial-expression inference, a real-time Web Audio API playback engine, and a persistent Dark/Light theme system.

- **Backend (`backend/app/`):** FastAPI (`backend/app/main.py`) with Pydantic schemas (`backend/app/schemas.py`), SQLAlchemy 2.0 ORM (`backend/app/database.py`), and **13 relational tables** (`backend/app/models.py`): `users`, `user_preferences`, `genres`, `artists`, `songs`, `expression_compatibility`, `playlists`, `playlist_tracks`, `listening_history`, `recommendation_logs`, `user_feedback`, `experimental_sessions`, and `experimental_results`. Defaults to zero-config SQLite with `PRAGMA foreign_keys=ON;` and `PRAGMA journal_mode=WAL;` (`backend/app/database.py`, lines 30–36), keeping a PostgreSQL-compatible schema (`backend/app/schema_postgres.sql`).
- **Frontend (`frontend/src/`):** React `18.3.1`, TypeScript `5.7.2`, Vite `6.0.5`, Tailwind CSS `3.4.17`, `framer-motion`, `lucide-react`, and `recharts` (`frontend/package.json`). Uses `Plus Jakarta Sans` + `JetBrains Mono` (`tabular-nums`).
- **On-Device Computer Vision (`frontend/src/lib/localVision.ts`):** Runs `@vladmandic/face-api` (`^1.7.15`) directly in the browser using `TinyFaceDetector` (`inputSize: 320`, `scoreThreshold: 0.45`) and `FaceExpressionNet`. Model weights are bundled locally in `frontend/public/models/`:
  - `tiny_face_detector_model-weights_manifest.json` (`3,219` bytes) / `tiny_face_detector_model.bin` (`193,321` bytes)
  - `face_expression_model-weights_manifest.json` (`6,980` bytes) / `face_expression_model.bin` (`329,468` bytes)
  - Camera frames **never leave the browser** and are never saved to disk. `LiveCameraPage.tsx` stops all media tracks on component unmount (`stopCamera`, lines 25–41).
  - An optional server-side OpenCV Haar-cascade + ONNX (`emotion-ferplus-8.onnx`) abstaining pipeline also exists in `backend/app/cv/detector.py` (lines 55–317); because no pretrained FER+ `.onnx` weights are bundled in the repo, it reports `no_model_loaded` rather than fabricating predictions.
- **Audio Engine & Media Controls (`frontend/src/lib/audioEngine.ts`, `frontend/src/context/PlayerContext.tsx`):** `SynthAudioEngine` provides real-time client-side polyphonic Web Audio API synthesis routed through a `BiquadFilterNode`, `GainNode`, and `AnalyserNode` (`fftSize = 256`, `smoothingTimeConstant = 0.82`) feeding the live canvas waveform visualizer (`frontend/src/components/WaveformVisualizer.tsx`). Real local or uploaded audio files (`MP3`, `WAV`, `OGG`, `M4A`, `FLAC`, `WEBM`) play through HTML5 `<audio>`. `PlayerContext.tsx` wires `navigator.mediaSession` metadata/handlers and global keyboard shortcuts (`Space`, `ArrowLeft`, `ArrowRight`, `M`).
- **Theme Engine (`frontend/src/context/ThemeContext.tsx`, `frontend/src/components/ThemeToggle.tsx`, `frontend/src/index.css`):** Persists theme choice under `localStorage` key `affectivebeat_theme`, defaulting to **Dark Mode** (`#0b0c10` canvas, `#14161d` cards, `rgba(255,255,255,0.08)` hairlines) with a toggleable **Light Mode** (`#ffffff` canvas, `#f8f9fa` washes, `#e5e7eb` hairlines) and calming low-arousal mood tokens transitioning over `800ms ease`.

### Data-Flow Diagram

```mermaid
flowchart LR
    A["Webcam (local browser)"] --> B["face-api.js<br/>TinyFaceDetector + FaceExpressionNet"]
    B --> C{"Quality & Class Gate<br/>brightness, face count,<br/>exclude fear/disgust"}
    C -- "valid (5 classes)" --> D["Probability Vector x_t<br/>{happy, sad, angry, neutral, surprised}"]
    C -- "abstain / missing" --> E["available = false<br/>(no face frames uploaded)"]
    D --> F["Temporal Filter (FastAPI)<br/>ContextFilter.step — Eq. (1)<br/>tau, beta, H + Manual Override"]
    E --> F
    F --> G["Context Vector q_t<br/>(or uniform fallback u)"]
    G --> H["Eq. (2) Ranker<br/>score_catalog / rank_top_k<br/>lambda + learned v[g]"]
    H --> I["Top-5 Recommendations<br/>+ SQLite RecommendationLog"]
    I --> J["Web Audio Player<br/>SynthAudioEngine (AnalyserNode)<br/>or HTML5 Audio"]
    J -. "voluntary rating only<br/>(never skips)" .-> K["Eq. (3) Feedback<br/>update_genre_preference (eta)"]
    K -. "updates v[g]" .-> H
```

---

## 2. Equation & Hyperparameter Traceability Matrix

| Manuscript Item | Formula / Specification | Code Path | Symbol / Function | Default / Verified Value | Line Range |
|---|---|---|---|---|---|
| **Vocabulary ($K=5$)** | $E = \{\text{happy}, \text{sad}, \text{angry}, \text{neutral}, \text{surprised}\}$ | `backend/app/engine/constants.py` | `EXPRESSIONS`, `K`, `EXPR_TO_IDX` | `K = 5` | L6–L8 |
| **Excluded-class abstention** (backend) | Abstain on `fear`, `disgust`, `contempt` | `backend/app/engine/constants.py`<br/>`backend/app/cv/detector.py` | `EXCLUDED_EXPRESSIONS`<br/>`VisionPipeline.map_raw_classifier_output` | `frozenset({"fear", "disgust", "contempt"})` | L12<br/>L253–L314 |
| **Excluded-class abstention** (browser) | Abstain on `fearful` → `fear`, `disgusted` → `disgust`; reject low light (`< 42`), `0` faces, `> 1` faces | `frontend/src/lib/localVision.ts` | `EXCLUDED_MAP`, `analyzeVideoFrame` | Low-light threshold `42` (browser) / `45.0` (OpenCV) | L30–L33, L74–L216 |
| **Eq. (1)** Temporal smoothing & gating | $q_t = \beta x_t + (1 - \beta) q_{t-1}$; accept if $\max(p_t) \ge \tau$; fallback to $u=[1/K,\dots,1/K]$ when `age > H`; re-initialize $q$ after expiry; ungated uses $u$ when missing | `backend/app/engine/context.py` | `uniform_context`<br/>`ContextFilter.step` (ungated)<br/>`ContextFilter.step` (gated) | $\beta = 0.35$, $\tau = 0.50$, $H = 3$ | L23–L25<br/>L241–L265<br/>L267–L334 |
| **Manual override** | Immediate precedence over filter without waiting for recovery | `backend/app/engine/context.py`<br/>`backend/app/api/recommend.py` | `ContextFilter.set_manual_override`<br/>`recommendation_step` | `override_expression` / `override_preference_only` | L107–L165<br/>L178–L184 |
| **Eq. (2)** Personalized scoring | $s_j = \lambda (q_t \cdot m_j) + (1 - \lambda) v[g_j]$ with deterministic ascending catalog-index tie-breaking (`mergesort`) | `backend/app/engine/recommender.py` | `score_catalog`<br/>`rank_top_k`<br/>`explain_ranking` | $\lambda = 0.65$, $k = 5$ | L19–L37<br/>L40–L66<br/>L100–L141 |
| **Eq. (3)** Voluntary feedback | $v'[g] = (1 - \eta) v[g] + \eta r$ for explicit $r \in [0, 1]$ only (never inferred from skips) | `backend/app/engine/recommender.py`<br/>`backend/app/api/recommend.py` | `update_genre_preference`<br/>`submit_feedback` | $\eta = 0.15$ | L69–L86<br/>L431–L488 |
| **Eq. (4)** Oracle utility | $U_j = 0.65\, I(c_j = z_t) + 0.35\, w[g_j]$ | `backend/app/engine/metrics.py` | `compute_oracle_utilities` | `0.65` context / `0.35` pref | L25–L35 |
| **Eq. (5)** DCG@5 | $\mathrm{DCG}@5 = \sum_{r=1}^{5} U_{\pi(r)} / \log_2(r + 1)$ | `backend/app/engine/metrics.py` | `dcg_at_k` | `k = 5` | L38–L44 |
| **Eq. (6)** nDCG@5 | $\mathrm{nDCG}@5 = \mathrm{DCG}@5 / \mathrm{IDCG}@5$ | `backend/app/engine/metrics.py` | `ndcg_at_k` | `k = 5` | L47–L58 |
| **Churn, Recovery & Bootstrap** | Top-1 switches (step 0 excluded); 3rd consecutive matching tag recovery delay; 2,000-draw paired session bootstrap | `backend/app/engine/metrics.py` | `compute_churn_rate`<br/>`compute_transition_recovery_delay`<br/>`paired_session_bootstrap` | `consecutive_required = 3`<br/>`n_draws = 2000` | L61–L66<br/>L69–L105<br/>L108–L137 |
| **Five policies** | `history` (pref-only), `hard`, `frame`, `smooth`, `gated` | `backend/app/engine/constants.py`<br/>`backend/app/engine/context.py` | `POLICY_IDS`, `POLICY_LABELS`<br/>`ContextFilter.step` | Default `policy = "gated"` | L35–L42<br/>L173–L334 |

### Default Hyperparameter Summary

| Symbol | Meaning | Backend Constant (`constants.py`) | DB Default (`models.py`) | Frontend Default (`SessionContext.tsx`) |
|---|---|---|---|---|
| `β` (`beta`) | Exponential smoothing weight on new observation $x_t$ | `DEFAULT_BETA = 0.35` (L27) | `User.pref_beta = 0.35` (L56) | `beta: 0.35` (L64) |
| `τ` (`tau`) | Confidence gate threshold on $\max(p_t)$ | `DEFAULT_TAU = 0.50` (L28) | `User.pref_tau = 0.50` (L57) | `tau: 0.5` (L65) |
| `H` (`horizon`) | Age expiry horizon (decision steps before fallback $u$) | `DEFAULT_H = 3` (L29) | `User.pref_horizon = 3` (L58) | `horizon: 3` (L66) |
| `λ` (`lam`) | Context alignment weight in Eq. (2) | `DEFAULT_LAMBDA = 0.65` (L30) | `User.pref_lambda = 0.65` (L59) | `lam: 0.65` (L67) |
| `η` (`eta`) | Voluntary feedback learning rate in Eq. (3) | `DEFAULT_ETA = 0.15` (L32) | `User.pref_eta = 0.15` (L60) | `eta: 0.15` (L68) |
| `k` (`top_k`) | Top-k recommendations returned | `DEFAULT_TOP_K = 5` (L31) | — | — |

---

## 3. Benchmark & Visualization Evidence (Tables III–V & Fig. 2)

All benchmark figures and tables on `/experiments` (`frontend/src/pages/ExperimentsPage.tsx`) are **strictly isolated from consumer pages** and labeled `SYNTHETIC SIMULATION · ISOLATED BENCHMARK`.

### Artifact Inventory & Source Classification

| UI Surface / Artifact | File / Route | Generator / Loader | Evidence Classification |
|---|---|---|---|
| **Interactive Recharts: Fig. 2 — Top-1 Churn %** | `/experiments` (`ExperimentsPage.tsx`, L120–L139) | `GET /api/experiments/summary` (`all_benchmarks.json`) | **SYNTHETIC_SIMULATION** (baseline/simulated) |
| **Interactive Recharts: Threshold Sensitivity (τ)** | `/experiments` (`ExperimentsPage.tsx`, L141–L161) | `GET /api/experiments/summary` (`all_benchmarks.json`) | **SYNTHETIC_SIMULATION** (baseline/simulated) |
| **Interactive Table III — Main Study Summary** | `/experiments` (`ExperimentsPage.tsx`, L165–L198)<br/>`experiments/outputs/table3_main_summary.csv` | `experiments/run_benchmarks.py` (L39–L53) | **SYNTHETIC_SIMULATION** (baseline/simulated) |
| **Interactive Tables IV & V — Paired CIs & Recovery Delay** | `/experiments` (`ExperimentsPage.tsx`, L202–L230)<br/>`experiments/outputs/main_study.json` | `experiments/run_benchmarks.py` (L85) | **SYNTHETIC_SIMULATION** (baseline/simulated) |
| **Interactive Recharts: Stress Test Paired Δ nDCG@5** | `/experiments` (`ExperimentsPage.tsx`, L232–L251)<br/>`experiments/outputs/stress_test_summary.csv` | `experiments/run_benchmarks.py` (L63–L82) | **SYNTHETIC_SIMULATION** (baseline/simulated) |
| **Interactive Ablation Sandbox** | `/experiments` (`ExperimentsPage.tsx`, L255–L292) | `POST /api/experiments/run-custom` (`backend/app/api/experiments.py`, L51–L111) | **SYNTHETIC_SIMULATION** (on-demand 20 sessions) |
| **Matplotlib PNG: `churn_comparison.png`** | `experiments/outputs/churn_comparison.png` | `experiments/plots.py` `generate_all_plots` (L38–L65) | **SYNTHETIC_SIMULATION** (baseline/simulated) |
| **Matplotlib PNG: `ndcg_comparison.png`** | `experiments/outputs/ndcg_comparison.png` | `experiments/plots.py` `generate_all_plots` (L67–L87) | **SYNTHETIC_SIMULATION** (baseline/simulated) |
| **Matplotlib PNG: `threshold_sensitivity.png`** | `experiments/outputs/threshold_sensitivity.png` | `experiments/plots.py` `generate_all_plots` (L89–L114) | **SYNTHETIC_SIMULATION** (baseline/simulated) |
| **Matplotlib PNG: `stress_test.png`** | `experiments/outputs/stress_test.png` | `experiments/plots.py` `generate_all_plots` (L116–L140) | **SYNTHETIC_SIMULATION** (baseline/simulated) |
| **Matplotlib PNG: `confusion_matrix_noisy_synthetic.png`** | `experiments/outputs/confusion_matrix_noisy_synthetic.png` | `experiments/plots.py` `generate_all_plots` (L142–L165) | **SYNTHETIC_SIMULATION** (NOT real camera) |
| **Matplotlib PNG: `ranking_latency.png`** | `experiments/outputs/ranking_latency.png` | `experiments/plots.py` `generate_all_plots` (L167–L186) | **SYNTHETIC_SIMULATION** (ranking stage only; excludes CV inference) |
| **Session Telemetry Dashboard** | `/analytics` (`frontend/src/pages/AnalyticsPage.tsx`) | `GET /api/recommend/logs?limit=150` (`RecommendationLog` SQLite table) | **MEASURED FROM LIVE SQLITE / API RUNS** |

Additional exported data files in `experiments/outputs/`: `main_study_sessions.csv`, `threshold_sensitivity.csv`, `threshold_sensitivity.json`, `stress_test.json`, and `all_benchmarks.json`. PNG plots on `/experiments` are served via `GET /api/experiments/artifacts/{filename}` (`backend/app/api/experiments.py`, L114–L122) and wrapped in white `.plot-frame` containers in Dark Mode (`frontend/src/index.css`, L409–L416).

### Verified Reproduced Synthetic Metrics (from `experiments/outputs/*.csv` and `main_study.json`)

**Table III — Main Study (Seed `20261218`, 300 tracks, 6 genres, 60 sessions × 120 steps):**

| Condition | Policy | nDCG@5 | Match % | Regret | Churn % | Fallback % | Mean Rank Latency (ms) |
|---|---|---|---|---|---|---|---|
| Clean | `history` | 0.4296 | 18.33% | 0.5416 | 0.00% | 100.00% | 0.0251 |
| Clean | `hard` | 0.9126 | 88.88% | 0.0826 | 22.76% | 1.81% | 0.0259 |
| Clean | `frame` | 0.9126 | 88.88% | 0.0826 | 22.76% | 1.81% | 0.0249 |
| Clean | `smooth` | 0.9622 | 96.08% | 0.0358 | 4.45% | 1.81% | 0.0291 |
| Clean | **`gated`** | **0.9621** | **96.07%** | **0.0359** | **4.29%** | **0.07%** | **0.0269** |
| Noisy | `history` | 0.4223 | 17.50% | 0.5453 | 0.00% | 100.00% | 0.0220 |
| Noisy | `hard` | 0.8513 | 79.81% | 0.1403 | 36.41% | 1.97% | 0.0243 |
| Noisy | `frame` | 0.8512 | 79.81% | 0.1403 | 36.41% | 1.97% | 0.0254 |
| Noisy | `smooth` | 0.9492 | 94.08% | 0.0475 | 7.10% | 1.97% | 0.0271 |
| Noisy | **`gated`** | **0.9259** | **90.69%** | **0.0696** | **6.48%** | **2.49%** | **0.0281** |
| Missing | `history` | 0.4494 | 20.83% | 0.5236 | 0.00% | 100.00% | 0.0208 |
| Missing | `hard` | 0.7968 | 71.71% | 0.1929 | 43.21% | 25.57% | 0.0230 |
| Missing | `frame` | 0.7968 | 71.71% | 0.1929 | 43.21% | 25.57% | 0.0216 |
| Missing | `smooth` | 0.9417 | 92.93% | 0.0549 | 7.63% | 25.57% | 0.0246 |
| Missing | **`gated`** | **0.9435** | **93.17%** | **0.0533** | **4.59%** | **1.10%** | **0.0255** |

**Tables IV & V — Paired Bootstrap (`Gated − Frame`, Seed `99`, 2,000 draws) & Recovery Delay (180 transitions each, 0 unrecovered):**

| Condition | Δ nDCG@5 [95% CI] | Frame Delay (steps) | Smooth Delay (steps) | Gated Delay (steps) |
|---|---|---|---|---|
| Clean | +0.0494 [0.0452, 0.0539] | 2.66 | 3.29 | 3.33 |
| Noisy | +0.0747 [0.0673, 0.0823] | 3.58 | 3.46 | 4.19 |
| Missing | +0.1467 [0.1368, 0.1560] | 5.64 | 3.65 | 4.17 |

**Threshold Sensitivity (`threshold_sensitivity.csv`, Seed `20261219`):**

| τ | nDCG@5 | Match % | Regret | Churn % | Fallback % |
|---|---|---|---|---|---|
| 0.35 | 0.9488 | 93.96% | 0.0486 | 6.55% | 0.01% |
| 0.50 | 0.9248 | 90.46% | 0.0713 | 6.60% | 2.01% |
| 0.65 | 0.7798 | 69.36% | 0.2084 | 13.43% | 25.36% |

**Stress Test (`stress_test_summary.csv`, Seed `20261220`, Bootstrap Seed `20261222`, 2,000 draws):**

| Scenario | Gated − Frame [95% CI] | Gated − Smooth [95% CI] | Churn % (F / S / G) | Gated Fallback % |
|---|---|---|---|---|
| `noisy_ref` | +0.0707 [0.0639, 0.0774] | −0.0241 [−0.0284, −0.0201] | 35.92% / 7.25% / 6.36% | 2.58% |
| `rapid` | −0.1209 [−0.1315, −0.1102] | −0.0892 [−0.0968, −0.0816] | 46.60% / 26.43% / 22.98% | 2.47% |
| `burst` | +0.0699 [0.0616, 0.0779] | −0.0760 [−0.0941, −0.0585] | 31.37% / 7.16% / 7.77% | 20.33% |
| `combined` | −0.0866 [−0.0973, −0.0752] | −0.0693 [−0.0789, −0.0597] | 36.46% / 21.15% / 18.74% | 21.29% |

*Implementation note:* The manuscript `.docx` did not distribute the exact internal `np.random.default_rng` draw sequence, so minor numeric differences relative to manuscript tables arise from RNG draw order while preserving policy trends and relative rankings.

---

## 4. Security, Privacy & Verification Evidence

### Backend Test Suite (`pytest`)

Executed against Python `3.12.10` / `pytest 9.2.0`: **`17 passed, 1 warning in 15.30s`** (warning is upstream `StarletteDeprecationWarning` regarding `httpx` vs `httpx2` in `fastapi/testclient.py`).

- `backend/tests/test_api.py` (4 tests): `test_health_and_catalog`, `test_auth_lifecycle_and_delete`, `test_recommend_step_fallback_override_and_feedback`, `test_playlists_favourites_history_and_experiments`.
- `backend/tests/test_benchmarks.py` (3 tests): `test_main_study_deterministic_and_trends`, `test_threshold_sensitivity_fallback_monotone`, `test_stress_test_structure_and_determinism`.
- `backend/tests/test_engine.py` (7 tests): `test_gated_smoothing_eq1_and_expiry_reinit`, `test_manual_override_takes_immediate_precedence`, `test_ungated_smoother_missing_uses_uniform`, `test_scoring_eq2_and_deterministic_tie_breaking`, `test_voluntary_feedback_eq3`, `test_oracle_utility_dcg_ndcg_churn_recovery`, `test_excluded_classes_abstain`.
- `backend/tests/test_security_regressions.py` (3 tests): `test_malformed_jwt_tokens_return_401`, `test_upload_magic_bytes_size_cap_ownership_and_delete_cleanup`, `test_concurrent_filter_steps_and_ttl_eviction`.

### Verified Security & Privacy Controls

| Control | Implementation | Verified Behavior |
|---|---|---|
| **Password Hashing & Session Tokens** | `backend/app/security.py` (L25–L137) | Per-user 16-byte random salt `scrypt` (`n=16384, r=8, p=1, dklen=32`), constant-time `hmac.compare_digest`, HMAC-SHA256 tokens. Malformed, bad-signature, non-JSON, non-int `sub`, non-numeric `exp`, and expired tokens all return HTTP `401`. |
| **Chunked Upload Caps & Magic-Byte Checks** | `backend/app/api/catalog.py` (L22–L43, L125–L184)<br/>`backend/app/config.py` (L38) | Streams uploads in `256 KB` chunks (`UPLOAD_CHUNK_BYTES = 1024 * 256`). Validates extension + MIME prefix + header magic bytes (`RIFF`/`WAVE`, `OggS`, `fLaC`, `ID3`/MPEG frame sync, `ftyp`, WebM EBML) → HTTP `400` on spoofed/empty files. Enforces `MAX_UPLOAD_MB` (default `25` MB) → HTTP `413` and unlinks partial files on failure. |
| **Owner-Gated Audio Streaming** | `backend/app/api/catalog.py` (L226–L240) | Rejects path traversal (`/`, `\`, `..`) with `400`, missing/invalid auth with `401` (supports Bearer header or `?token=` query param for `<audio src>`), and cross-user access (`!filename.startswith(f"u{user.id}_")`) with `403`. |
| **Per-Session Filter Locks & TTL Eviction** | `backend/app/api/recommend.py` (L34–L97, L170–L192) | Holds per-entry `threading.Lock` across hyperparameter mutation, override, and `ContextFilter.step()` (verified with 6 threads / 8 concurrent requests producing unique step indices `1..8`). Bounded `OrderedDict` (`_MAX_FILTER_SESSIONS = 1000`, `_FILTER_TTL_SECONDS = 3600.0`). |
| **Rate Limiting, CORS & Security Headers** | `backend/app/main.py` (L25–L97)<br/>`backend/app/config.py` (L28–L36) | Sliding-window limiter (`RATE_LIMIT_PER_MINUTE = 240`, HTTP `429`) with periodic stale-IP pruning (`> 120s` or `> 2000` buckets), explicit local CORS origins/methods/headers, and headers `X-Process-Time-Ms`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`. |
| **Account Deletion & Orphan File Cleanup** | `backend/app/api/auth.py` (L181–L222) | `DELETE /api/auth/me` deletes owned uploaded `Song` rows, unlinks matching `u{uid}_*` files from `UPLOAD_DIR`, cascades user DB records, calls `clear_user_filter_states(uid)`, and invalidates the catalog cache. |
| **Zero Facial-Image Retention** | `backend/app/config.py` (L37), `backend/app/main.py` (L106), `frontend/src/lib/localVision.ts` (L3–L4) | `retain_face_images = False` hard-enforced. Camera defaults to OFF, processes frames locally in memory, and stops tracks on page exit. |

### Verified Frontend Build & Browser Checks (Commit `250b22a`)

- **Type-check & Production Build:** `npx tsc -b && npx vite build` exited `0` with **0 errors** and **0 CSS warnings** (`2,472` modules; `dist/assets/index-DHtPgX6l.css 43.76 kB`, `dist/assets/index-ApGedsLN.js 2,225.43 kB`).
- **Dark Mode Default + Light Toggle:** `ThemeContext.tsx` defaults to `dark` (`#0b0c10` / `#14161d`), persists in `localStorage` (`affectivebeat_theme`), and toggles cleanly to Light Mode (`#ffffff` / `#f8f9fa`) with no mid-transition gray flash observed on `/`, `/dashboard`, or `/player`.
- **Calming Low-Arousal Mood Palette (`800ms ease`):** `frontend/src/index.css` (L83–L144, L187–L209) defines `data-mood` tokens for both themes, including de-escalating Dusty Eucalyptus (`#68b09f` dark / `#4f8a7c` light) for `angry`.
- **Media Session & Keyboard Controls:** `PlayerContext.tsx` (L295–L347) wires `navigator.mediaSession` (`play`, `pause`, `previoustrack`, `nexttrack`, `seekto`) plus `Space`, `ArrowLeft`, `ArrowRight`, and `M` shortcuts.
- **Responsive Viewport Verification (`http://127.0.0.1:5173`):**
  - Inline SVG 4-bar waveform favicon and `<title>AffectiveBeat — Music by mood</title>` verified on `/`.
  - Desktop (`1440×900`): `/recommendations`, `/playlists`, `/history`, `/favourites` (Dark Mode) and `/`, `/dashboard`, `/player` (Dark ↔ Light toggle) verified.
  - Mobile (`390×844`): **0 horizontal page overflow** across `/recommendations`, `/playlists`, `/history`, `/favourites`, `/dashboard`, and `/player` (on `/history`, the `401px` table scrolls cleanly inside its `350px` `overflow-x-auto` wrapper).
  - **0 console errors** and **0 failed network requests (`status >= 400`)**.

### Remaining Items Requiring Human Evaluation

1. **Physical Webcam & Lighting Trials:** Live `TinyFaceDetector` / `FaceExpressionNet` accuracy, false-abstention rates, low-light behavior, FPS, and end-to-end latency across real hardware, skin tones, glasses, and ambient lighting conditions.
2. **Real Audio Speaker / Headphone Listening Checks:** Audible balance and latency of `SynthAudioEngine`, real-world codec decoding across browsers for uploaded `MP3`/`WAV`/`OGG`/`M4A`/`FLAC`/`WEBM` tracks, and OS-level `navigator.mediaSession` media-key handling.
3. **Consented Human Study:** Subjective music relevance, preference-adaptation utility, and perceived calm/comfort require an IRB/ethically approved user study rather than synthetic Dirichlet simulation.

---

## 5. Reproducibility Commands

### One-Command Startup (Windows 11 PowerShell)

```powershell
.\start.ps1
```

Handles virtual-env creation, benchmark generation (if missing), automatic free-port selection starting at `8000` (backend) and `5173` (frontend), and portable Node.js detection if present beside the repo.

### Manual Step-by-Step Setup & Verification

```powershell
# 1. Install backend dependencies (from repository root)
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt

# 2. (Optional) Regenerate all synthetic benchmark CSV/JSON/PNG artifacts
.\.venv\Scripts\python.exe experiments\run_benchmarks.py

# 3. Run backend automated test suite (expects 17 passed)
.\.venv\Scripts\python.exe -m pytest -v

# 4. Run FastAPI backend
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000

# 5. Install frontend dependencies, verify build, and start dev server (new terminal)
cd frontend
npm install
npx tsc -b && npx vite build
npm run dev -- --host 127.0.0.1 --port 5173
```

If port `8000` is occupied locally, start uvicorn on `8001` and set `$env:VITE_API_TARGET = "http://127.0.0.1:8001"` before running `npm run dev`.
