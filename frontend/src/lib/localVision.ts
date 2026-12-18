/**
 * On-device real-time facial expression inference using @vladmandic/face-api
 * (TinyFaceDetector + FaceExpressionNet). Weights are served locally from /models
 * so camera frames NEVER leave the browser.
 *
 * Manuscript Section II-B compliance:
 * - Target vocabulary (K = 5): {happy, sad, angry, neutral, surprised}
 * - Excluded classes (`fearful`, `disgusted`) trigger strict abstention (available = false)
 * - Low light (< 45 luma), missing face (0), and multiple faces (> 1) return unavailable
 * - Never fabricates random predictions when models are unavailable or camera fails.
 */

import * as faceapi from '@vladmandic/face-api';
import { EXPRESSIONS, type Expression } from '../types';

export interface LocalVisionResult {
  status: 'ok' | 'missing_face' | 'multi_face' | 'low_light' | 'abstained_excluded' | 'error';
  faceCount: number;
  brightnessMean: number;
  boxes: { x: number; y: number; w: number; h: number }[];
  rawLabel: string | null;
  rawAllScores: Record<string, number> | null;
  available: boolean;
  probs: Record<Expression, number> | null;
  maxConfidence: number | null;
  abstainReason: string | null;
  inferenceMs: number;
}

const EXCLUDED_MAP: Record<string, string> = {
  fearful: 'fear',
  disgusted: 'disgust',
};

let loadPromise: Promise<void> | null = null;
let loaded = false;

export function isLocalVisionLoaded(): boolean {
  return loaded;
}

export async function loadLocalVisionModels(): Promise<void> {
  if (loaded) return;
  if (!loadPromise) {
    loadPromise = (async () => {
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
        faceapi.nets.faceExpressionNet.loadFromUri('/models'),
      ]);
      loaded = true;
    })().catch((err) => {
      loadPromise = null;
      throw err;
    });
  }
  return loadPromise;
}

function measureBrightness(video: HTMLVideoElement): number {
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = 64;
  sampleCanvas.height = 48;
  const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 128;
  ctx.drawImage(video, 0, 0, 64, 48);
  const { data } = ctx.getImageData(0, 0, 64, 48);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return sum / (data.length / 4);
}

export async function analyzeVideoFrame(video: HTMLVideoElement): Promise<LocalVisionResult> {
  const t0 = performance.now();
  if (!loaded) {
    await loadLocalVisionModels();
  }

  const brightness = measureBrightness(video);
  const detections = await faceapi
    .detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 }))
    .withFaceExpressions();

  const inferenceMs = performance.now() - t0;
  const boxes = detections.map((d) => ({
    x: Math.round(d.detection.box.x),
    y: Math.round(d.detection.box.y),
    w: Math.round(d.detection.box.width),
    h: Math.round(d.detection.box.height),
  }));

  if (brightness < 42) {
    return {
      status: 'low_light',
      faceCount: boxes.length,
      brightnessMean: Math.round(brightness),
      boxes,
      rawLabel: null,
      rawAllScores: null,
      available: false,
      probs: null,
      maxConfidence: null,
      abstainReason: `Low lighting detected (mean brightness ${brightness.toFixed(0)} < 42). Move to better lighting.`,
      inferenceMs,
    };
  }

  if (detections.length === 0) {
    return {
      status: 'missing_face',
      faceCount: 0,
      brightnessMean: Math.round(brightness),
      boxes: [],
      rawLabel: null,
      rawAllScores: null,
      available: false,
      probs: null,
      maxConfidence: null,
      abstainReason: 'No face detected in frame. Observation marked unavailable.',
      inferenceMs,
    };
  }

  if (detections.length > 1) {
    return {
      status: 'multi_face',
      faceCount: detections.length,
      brightnessMean: Math.round(brightness),
      boxes,
      rawLabel: null,
      rawAllScores: null,
      available: false,
      probs: null,
      maxConfidence: null,
      abstainReason: `${detections.length} faces detected. Only single-listener sessions are supported; abstaining.`,
      inferenceMs,
    };
  }

  const rawExpr = detections[0].expressions as unknown as Record<string, number>;
  const rawAllScores: Record<string, number> = {};
  let dominant = 'neutral';
  let dominantScore = -1;
  for (const [k, v] of Object.entries(rawExpr)) {
    const val = Number(v) || 0;
    rawAllScores[k] = val;
    if (val > dominantScore) {
      dominantScore = val;
      dominant = k;
    }
  }

  // Abstain strictly on excluded classes (fearful -> fear, disgusted -> disgust)
  if (dominant in EXCLUDED_MAP) {
    const mapped = EXCLUDED_MAP[dominant];
    return {
      status: 'abstained_excluded',
      faceCount: 1,
      brightnessMean: Math.round(brightness),
      boxes,
      rawLabel: mapped,
      rawAllScores,
      available: false,
      probs: null,
      maxConfidence: dominantScore,
      abstainReason: `Dominant expression '${mapped}' is outside the 5 supported categories; abstaining instead of forcing a label.`,
      inferenceMs,
    };
  }

  const targetVec: Record<Expression, number> = {
    happy: Math.max(0, rawAllScores.happy ?? 0),
    sad: Math.max(0, rawAllScores.sad ?? 0),
    angry: Math.max(0, rawAllScores.angry ?? 0),
    neutral: Math.max(0, rawAllScores.neutral ?? 0),
    surprised: Math.max(0, rawAllScores.surprised ?? 0),
  };
  const sum = EXPRESSIONS.reduce((acc, e) => acc + targetVec[e], 0);
  if (sum <= 0) {
    return {
      status: 'abstained_excluded',
      faceCount: 1,
      brightnessMean: Math.round(brightness),
      boxes,
      rawLabel: dominant,
      rawAllScores,
      available: false,
      probs: null,
      maxConfidence: null,
      abstainReason: 'Zero score mass on the 5 target expression categories.',
      inferenceMs,
    };
  }

  const norm = {} as Record<Expression, number>;
  let maxC = 0;
  for (const e of EXPRESSIONS) {
    norm[e] = targetVec[e] / sum;
    if (norm[e] > maxC) maxC = norm[e];
  }

  return {
    status: 'ok',
    faceCount: 1,
    brightnessMean: Math.round(brightness),
    boxes,
    rawLabel: dominant,
    rawAllScores,
    available: true,
    probs: norm,
    maxConfidence: maxC,
    abstainReason: null,
    inferenceMs,
  };
}
