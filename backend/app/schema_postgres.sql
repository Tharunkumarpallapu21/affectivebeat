-- PostgreSQL / Supabase-compatible DDL mirroring backend/app/models.py
-- Includes all 13 required relational tables, PK/FK constraints, CHECKs, UNIQUEs, and indexes.

CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    username VARCHAR(120) NOT NULL,
    password_hash VARCHAR(512) NOT NULL,
    is_guest BOOLEAN NOT NULL DEFAULT FALSE,
    camera_consent BOOLEAN NOT NULL DEFAULT FALSE,
    pref_beta DOUBLE PRECISION NOT NULL DEFAULT 0.35 CHECK (pref_beta BETWEEN 0.0 AND 1.0),
    pref_tau DOUBLE PRECISION NOT NULL DEFAULT 0.50 CHECK (pref_tau BETWEEN 0.0 AND 1.0),
    pref_horizon INTEGER NOT NULL DEFAULT 3 CHECK (pref_horizon >= 0),
    pref_lambda DOUBLE PRECISION NOT NULL DEFAULT 0.65 CHECK (pref_lambda BETWEEN 0.0 AND 1.0),
    pref_eta DOUBLE PRECISION NOT NULL DEFAULT 0.15 CHECK (pref_eta BETWEEN 0.0 AND 1.0),
    pref_policy VARCHAR(32) NOT NULL DEFAULT 'gated',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE genres (
    id SERIAL PRIMARY KEY,
    name VARCHAR(80) NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    color_hex VARCHAR(16) NOT NULL DEFAULT '#6366f1'
);

CREATE TABLE artists (
    id SERIAL PRIMARY KEY,
    name VARCHAR(160) NOT NULL UNIQUE,
    country VARCHAR(80) NOT NULL DEFAULT 'Independent',
    license_note VARCHAR(255) NOT NULL DEFAULT 'Synthesized CC0 Local Audio'
);

CREATE TABLE songs (
    id SERIAL PRIMARY KEY,
    catalog_index INTEGER NOT NULL UNIQUE,
    title VARCHAR(200) NOT NULL,
    artist_id INTEGER NOT NULL REFERENCES artists(id) ON DELETE RESTRICT,
    genre_id INTEGER NOT NULL REFERENCES genres(id) ON DELETE RESTRICT,
    primary_expression VARCHAR(32) NOT NULL CHECK (primary_expression IN ('happy','sad','angry','neutral','surprised')),
    duration_sec INTEGER NOT NULL DEFAULT 120 CHECK (duration_sec > 0),
    tempo_bpm INTEGER NOT NULL DEFAULT 100,
    key_signature VARCHAR(16) NOT NULL DEFAULT 'C major',
    audio_source VARCHAR(32) NOT NULL DEFAULT 'webaudio_synth',
    audio_url VARCHAR(512),
    license_label VARCHAR(160) NOT NULL DEFAULT 'Local Web Audio Synthesis (CC0)',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX ix_songs_genre_expr ON songs(genre_id, primary_expression);

CREATE TABLE expression_compatibility (
    id SERIAL PRIMARY KEY,
    song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
    expression VARCHAR(32) NOT NULL CHECK (expression IN ('happy','sad','angry','neutral','surprised')),
    score DOUBLE PRECISION NOT NULL CHECK (score BETWEEN 0.0 AND 1.0),
    UNIQUE (song_id, expression)
);
CREATE INDEX ix_compat_expr_score ON expression_compatibility(expression, score);

CREATE TABLE user_preferences (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    genre_id INTEGER NOT NULL REFERENCES genres(id) ON DELETE CASCADE,
    initial_value DOUBLE PRECISION NOT NULL DEFAULT 0.5 CHECK (initial_value BETWEEN 0.0 AND 1.0),
    learned_value DOUBLE PRECISION NOT NULL DEFAULT 0.5 CHECK (learned_value BETWEEN 0.0 AND 1.0),
    update_count INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, genre_id)
);

CREATE TABLE playlists (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(160) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    kind VARCHAR(32) NOT NULL DEFAULT 'custom',
    tag VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE playlist_tracks (
    id SERIAL PRIMARY KEY,
    playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (playlist_id, song_id)
);

CREATE TABLE listening_history (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
    listened_sec INTEGER NOT NULL DEFAULT 0,
    context_expression VARCHAR(32),
    source VARCHAR(32) NOT NULL DEFAULT 'player',
    played_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX ix_history_user_played ON listening_history(user_id, played_at DESC);

CREATE TABLE recommendation_logs (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_key VARCHAR(64) NOT NULL,
    step_index INTEGER NOT NULL DEFAULT 0,
    policy VARCHAR(32) NOT NULL,
    input_source VARCHAR(32) NOT NULL DEFAULT 'synthetic',
    accepted BOOLEAN NOT NULL,
    is_fallback BOOLEAN NOT NULL,
    is_override BOOLEAN NOT NULL DEFAULT FALSE,
    state_age INTEGER NOT NULL DEFAULT 0,
    max_confidence DOUBLE PRECISION,
    raw_probs_json JSONB,
    context_probs_json JSONB NOT NULL,
    recommended_song_ids JSONB NOT NULL,
    latency_ms DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    reason TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX ix_rec_logs_user_session ON recommendation_logs(user_id, session_key, created_at DESC);

CREATE TABLE user_feedback (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
    genre_id INTEGER NOT NULL REFERENCES genres(id) ON DELETE CASCADE,
    rating DOUBLE PRECISION NOT NULL CHECK (rating BETWEEN 0.0 AND 1.0),
    feedback_type VARCHAR(24) NOT NULL CHECK (feedback_type IN ('like','dislike','explicit_rating')),
    prev_pref_value DOUBLE PRECISION NOT NULL,
    new_pref_value DOUBLE PRECISION NOT NULL,
    eta DOUBLE PRECISION NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE experimental_sessions (
    id SERIAL PRIMARY KEY,
    study_name VARCHAR(80) NOT NULL,
    evidence_type VARCHAR(40) NOT NULL DEFAULT 'SYNTHETIC_SIMULATION',
    seed INTEGER NOT NULL,
    n_sessions INTEGER NOT NULL,
    n_steps INTEGER NOT NULL,
    params_json JSONB NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE experimental_results (
    id SERIAL PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES experimental_sessions(id) ON DELETE CASCADE,
    condition VARCHAR(64) NOT NULL,
    policy VARCHAR(32) NOT NULL,
    ndcg DOUBLE PRECISION NOT NULL,
    match_pct DOUBLE PRECISION NOT NULL,
    regret DOUBLE PRECISION NOT NULL,
    churn_pct DOUBLE PRECISION NOT NULL,
    fallback_pct DOUBLE PRECISION NOT NULL,
    recovery_delay_steps DOUBLE PRECISION,
    latency_mean_ms DOUBLE PRECISION,
    extra_json JSONB
);
