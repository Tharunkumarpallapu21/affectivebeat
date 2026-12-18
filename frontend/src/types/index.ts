export type Expression = 'happy' | 'sad' | 'angry' | 'neutral' | 'surprised';
export type PolicyId = 'history' | 'hard' | 'frame' | 'smooth' | 'gated';

export const EXPRESSIONS: Expression[] = ['happy', 'sad', 'angry', 'neutral', 'surprised'];

/**
 * Calming, low-arousal mood palette grounded in affective UX psychology:
 * - Happy: Soft Sage Gold (#B8934A)
 * - Sad: Warm Mist Blue (#5C82A6)
 * - Angry: Dusty Eucalyptus (#4F8A7C) — de-escalating cool teal-green
 * - Neutral: Cloud Slate (#64748B)
 * - Surprised: Soft Lavender-Gray (#7B7AA8)
 */
export const EXPR_META: Record<
  Expression,
  { label: string; color: string; wash: string; border: string; bg: string; emoji: string; insight: string }
> = {
  happy: {
    label: 'Happy',
    color: '#D4AF6A',
    wash: 'rgba(212, 175, 106, 0.14)',
    border: '#EAE0C8',
    bg: 'mood-badge-happy bg-[#B8934A]/10 text-[#7C6028] border-[#EAE0C8]',
    emoji: '😊',
    insight: 'Warm sage-gold resonance. Favoring uplifting melodies with steady forward energy.',
  },
  sad: {
    label: 'Sad',
    color: '#7DA4C9',
    wash: 'rgba(125, 164, 201, 0.14)',
    border: '#D2E0EC',
    bg: 'mood-badge-sad bg-[#5C82A6]/10 text-[#3B5B78] border-[#D2E0EC]',
    emoji: '😢',
    insight: 'Gentle mist-blue calm. Prioritizing spacious textures and reflective harmonies.',
  },
  angry: {
    label: 'Angry',
    color: '#68B09F',
    wash: 'rgba(104, 176, 159, 0.14)',
    border: '#CFE3DE',
    bg: 'mood-badge-angry bg-[#4F8A7C]/10 text-[#2E5E53] border-[#CFE3DE]',
    emoji: '😠',
    insight: 'De-escalating eucalyptus balance. Smoothing tension with grounded, structured rhythms.',
  },
  neutral: {
    label: 'Neutral',
    color: '#94A3B8',
    wash: 'rgba(148, 163, 184, 0.12)',
    border: '#E2E8F0',
    bg: 'mood-badge-neutral bg-[#64748B]/10 text-[#475569] border-[#E2E8F0]',
    emoji: '😐',
    insight: 'Cloud-slate equilibrium. Letting your established genre taste guide the queue calmly.',
  },
  surprised: {
    label: 'Surprised',
    color: '#A5A3D4',
    wash: 'rgba(165, 163, 212, 0.14)',
    border: '#DCDCEB',
    bg: 'mood-badge-surprised bg-[#7B7AA8]/10 text-[#4E4D78] border-[#DCDCEB]',
    emoji: '😲',
    insight: 'Soft lavender curiosity. Exploring bright dynamic shifts and expressive arrangements.',
  },
};

export const POLICY_META: Record<PolicyId, { label: string; short: string; color: string }> = {
  history: { label: 'Preference-only (History)', short: 'Pref-only', color: '#64748B' },
  hard: { label: 'Hard Mapping', short: 'Hard', color: '#B8934A' },
  frame: { label: 'Frame Ranking', short: 'Frame', color: '#5C82A6' },
  smooth: { label: 'Ungated Smoothing', short: 'Smooth', color: '#0D7490' },
  gated: { label: 'Gated Smoothing', short: 'Gated', color: '#4F8A7C' },
};

export interface User {
  id: number;
  email: string;
  username: string;
  is_guest: boolean;
  camera_consent: boolean;
  pref_beta: number;
  pref_tau: number;
  pref_horizon: number;
  pref_lambda: number;
  pref_eta: number;
  pref_policy: PolicyId;
  created_at: string;
}

export interface Genre {
  id: number;
  name: string;
  description: string;
  color_hex: string;
}

export interface GenrePreference {
  genre_id: number;
  genre_name: string;
  color_hex: string;
  initial_value: number;
  learned_value: number;
  update_count: number;
}

export interface Song {
  id: number;
  catalog_index: number;
  title: string;
  artist_name: string;
  genre_id: number;
  genre_name: string;
  genre_color: string;
  primary_expression: Expression;
  duration_sec: number;
  tempo_bpm: number;
  key_signature: string;
  audio_source: 'webaudio_synth' | 'user_upload';
  audio_url: string | null;
  license_label: string;
  compatibility: Record<Expression, number>;
}

export interface RankedSongItem {
  rank: number;
  song: Song;
  score: number;
  context_component: number;
  preference_component: number;
  reason: string;
}

export interface RecommendStepResponse {
  session_key: string;
  step_index: number;
  policy: PolicyId;
  accepted: boolean;
  is_fallback: boolean;
  is_override: boolean;
  state_age: number;
  horizon: number;
  max_confidence: number | null;
  status_label: string;
  reason: string;
  raw_probs: Record<Expression, number> | null;
  context_probs: Record<Expression, number>;
  recommendations: RankedSongItem[];
  latency_ms: number;
  oracle_ndcg5: number | null;
  oracle_top1_match: boolean | null;
}

export interface Playlist {
  id: number;
  name: string;
  description: string;
  kind: 'custom' | 'favourites' | 'expression' | 'genre';
  tag: string | null;
  created_at: string;
  tracks: Song[];
}

export interface HistoryItem {
  id: number;
  song: Song;
  listened_sec: number;
  context_expression: string | null;
  source: string;
  played_at: string;
}

export interface VisionStatus {
  opencv_available: boolean;
  face_detector_ready: boolean;
  onnx_runtime_available: boolean;
  expression_model_loaded: boolean;
  expression_model_name: string | null;
  expression_model_path: string;
  target_expressions: string[];
  excluded_expressions: string[];
  retain_face_images: boolean;
  honesty_notice: string;
}

export interface VisionAnalyzeResponse {
  status: string;
  face_count: number;
  brightness_mean: number;
  boxes: { x: number; y: number; w: number; h: number }[];
  raw_label: string | null;
  available: boolean;
  probs: Record<Expression, number> | null;
  max_confidence: number | null;
  abstain_reason: string | null;
  inference_ms: number;
  model_used: string | null;
  evidence_type: string;
  privacy_note: string;
}
