# System Architecture, Data-Flow & ER Diagrams

## 1. System Architecture (Manuscript Fig. 1)

```mermaid
flowchart LR
    subgraph Client ["React + TypeScript + Vite (Dark Mode)"]
        CAM["Opt-In Camera Preview\n(OFF by default)"]
        OVR["Manual Override /\nPreference-Only"]
        UI["12 Pages + Recharts\nAnalytics & Benchmarks"]
        AUDIO["Real Web Audio API Synth\n+ Uploaded Audio Player"]
    end

    subgraph API ["FastAPI Backend (Python 3.12)"]
        AUTH["Auth & Privacy\n(scrypt + HMAC JWT)"]
        CV["OpenCV Face Detector\n+ Optional ONNX FER+\n(Abstain: fear/disgust/contempt)"]
        FILT["Context Filter\nEq.(1) + Gate (τ, H)\n+ 5 Policies"]
        REC["Personalized Ranker\nEq.(2) + Tie-Break\nEq.(3) Voluntary Feedback"]
        EXP["Benchmark Engine\nSeeds 20261218/19/20"]
    end

    subgraph DB ["SQLAlchemy Relational DB"]
        SQLITE[("SQLite (local dev)\nPostgreSQL/Supabase DDL")]
    end

    CAM -->|"In-memory JPEG\n(discarded immediately)"| CV
    CV -->|"5-class probs or\navailable=False"| FILT
    OVR -->|"Immediate precedence"| FILT
    FILT -->|"q_t vector + age"| REC
    REC -->|"Top-5 + explanations"| UI
    UI -->|"User-controlled playback"| AUDIO
    AUTH --> SQLITE
    REC -->|"Logs (NO face images)"| SQLITE
    EXP -->|"CSV / JSON / PNG"| UI
```

## 2. Decision Data-Flow Pipeline

```mermaid
sequenceDiagram
    participant U as Listener
    participant FE as React Frontend
    participant CV as /api/vision/analyze
    participant RE as /api/recommend/step
    participant DB as SQLite / Postgres

    U->>FE: Grants explicit camera consent (or picks synthetic/manual)
    alt Camera Active
        FE->>CV: POST frame.jpg (volatile memory)
        CV->>CV: Check luma >= 45, face_count == 1, excluded classes
        CV-->>FE: probs (5 target classes) OR available=False + abstain_reason
        Note over CV: Raw frame bytes discarded immediately
    end
    FE->>RE: POST probs / available / policy / β,τ,H,λ / manual_override
    alt Manual Override Active
        RE->>RE: Bypass filter immediately (one-hot or uniform u)
    else Gated Policy
        RE->>RE: If valid & max(p_t) >= τ: re-init or Eq.(1) update, age=0
        RE->>RE: Else: age += 1; if age > H -> uniform fallback u
    end
    RE->>DB: Query 300 songs + compatibility + user learned v[g]
    RE->>RE: Eq.(2) scoring + mergesort tie-break by catalog_index
    RE->>DB: Persist recommendation_logs (NO images)
    RE-->>FE: Top-5 songs + explanations + state age + latency
    opt Voluntary Like/Dislike (Never from skips)
        U->>FE: Clicks thumbs up (r=1) or down (r=0)
        FE->>RE: POST /api/recommend/feedback
        RE->>DB: Eq.(3) v'[g] = (1-η)v[g] + ηr
    end
```

## 3. Entity-Relationship (ER) Diagram (13 Tables)

```mermaid
erDiagram
    USERS ||--o{ USER_PREFERENCES : has
    GENRES ||--o{ USER_PREFERENCES : scopes
    GENRES ||--o{ SONGS : classifies
    ARTISTS ||--o{ SONGS : performs
    SONGS ||--o{ EXPRESSION_COMPATIBILITY : maps
    USERS ||--o{ PLAYLISTS : owns
    PLAYLISTS ||--o{ PLAYLIST_TRACKS : contains
    SONGS ||--o{ PLAYLIST_TRACKS : referenced_by
    USERS ||--o{ LISTENING_HISTORY : logs
    SONGS ||--o{ LISTENING_HISTORY : played
    USERS ||--o{ RECOMMENDATION_LOGS : receives
    USERS ||--o{ USER_FEEDBACK : submits
    SONGS ||--o{ USER_FEEDBACK : rated
    GENRES ||--o{ USER_FEEDBACK : updates
    EXPERIMENTAL_SESSIONS ||--o{ EXPERIMENTAL_RESULTS : records
```
