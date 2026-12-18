"""Real Computer Vision module: OpenCV face detection + optional ONNX FER+ abstaining classifier.

Privacy & Scientific Honesty Guarantees:
- Never saves facial images to disk; all processing is strictly in memory.
- Never fabricates random predictions when no real classifier model is loaded.
- Detects missing face (0), multiple ambiguous faces (>1), and low-light frames (mean luma < 45).
- Abstains (returns available=False) whenever a pretrained classifier predicts an excluded class
  (fear, disgust, contempt) rather than forcing it into the 5 target classes.
"""

from __future__ import annotations

import time
from pathlib import Path
from typing import Any

import numpy as np

from ..config import settings
from ..engine.constants import EXCLUDED_EXPRESSIONS, EXPRESSIONS, K

try:
    import cv2  # type: ignore
    CV2_AVAILABLE = True
except Exception:
    cv2 = None
    CV2_AVAILABLE = False

try:
    import onnxruntime as ort  # type: ignore
    ORT_AVAILABLE = True
except Exception:
    ort = None
    ORT_AVAILABLE = False

# FER+ (ONNX Model Zoo emotion-ferplus-8.onnx) canonical class ordering
FERPLUS_CLASSES: tuple[str, ...] = (
    "neutral",
    "happy",
    "surprised",
    "sad",
    "angry",
    "disgust",
    "fear",
    "contempt",
)


def _softmax(logits: np.ndarray) -> np.ndarray:
    shifted = logits - np.max(logits)
    exps = np.exp(shifted)
    return exps / np.sum(exps)


class VisionPipeline:
    def __init__(self) -> None:
        self._cascade = None
        self._ort_session = None
        self._ort_input_name: str | None = None
        self._model_name: str | None = None
        self._init_detector()
        self._init_onnx()

    def _init_detector(self) -> None:
        if not CV2_AVAILABLE:
            return
        try:
            cascade_path = Path(cv2.data.haarcascades) / "haarcascade_frontalface_default.xml"
            if cascade_path.exists():
                self._cascade = cv2.CascadeClassifier(str(cascade_path))
        except Exception:
            self._cascade = None

    def _init_onnx(self) -> None:
        if not ORT_AVAILABLE:
            return
        model_path = Path(settings.onnx_model_path)
        if not model_path.exists():
            return
        try:
            self._ort_session = ort.InferenceSession(str(model_path), providers=["CPUExecutionProvider"])
            self._ort_input_name = self._ort_session.get_inputs()[0].name
            self._model_name = model_path.name
        except Exception:
            self._ort_session = None
            self._ort_input_name = None
            self._model_name = None

    def status(self) -> dict[str, Any]:
        loaded = self._ort_session is not None
        return {
            "opencv_available": CV2_AVAILABLE,
            "face_detector_ready": self._cascade is not None,
            "onnx_runtime_available": ORT_AVAILABLE,
            "expression_model_loaded": loaded,
            "expression_model_name": self._model_name,
            "expression_model_path": settings.onnx_model_path,
            "target_expressions": list(EXPRESSIONS),
            "excluded_expressions": sorted(EXCLUDED_EXPRESSIONS),
            "retain_face_images": False,
            "honesty_notice": (
                "Real ONNX expression classifier loaded and ready."
                if loaded
                else "OpenCV face detection is active, but no pretrained ONNX expression model file "
                f"was found at '{settings.onnx_model_path}'. This app will NEVER emit fake/random "
                "live predictions. Place an emotion-ferplus-8.onnx model at that path to enable live "
                "neural classification, or use manual override / synthetic input stream."
            ),
        }

    def analyze_image_bytes(self, raw_bytes: bytes) -> dict[str, Any]:
        t0 = time.perf_counter()
        if not CV2_AVAILABLE or self._cascade is None:
            return {
                "status": "error",
                "face_count": 0,
                "brightness_mean": 0.0,
                "boxes": [],
                "raw_label": None,
                "available": False,
                "probs": None,
                "max_confidence": None,
                "abstain_reason": "OpenCV face detector is not installed in this Python environment.",
                "inference_ms": (time.perf_counter() - t0) * 1000.0,
                "model_used": None,
            }

        arr = np.frombuffer(raw_bytes, dtype=np.uint8)
        frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if frame is None:
            return {
                "status": "error",
                "face_count": 0,
                "brightness_mean": 0.0,
                "boxes": [],
                "raw_label": None,
                "available": False,
                "probs": None,
                "max_confidence": None,
                "abstain_reason": "Unable to decode image frame.",
                "inference_ms": (time.perf_counter() - t0) * 1000.0,
                "model_used": None,
            }

        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        brightness = float(np.mean(gray))
        faces = self._cascade.detectMultiScale(gray, scaleFactor=1.15, minNeighbors=5, minSize=(48, 48))
        boxes = [
            {"x": int(x), "y": int(y), "w": int(w), "h": int(h)}
            for (x, y, w, h) in (faces if len(faces) > 0 else [])
        ]

        # Quality / safety checks per manuscript Section IV-A
        if brightness < 45.0:
            return {
                "status": "low_light",
                "face_count": len(boxes),
                "brightness_mean": round(brightness, 1),
                "boxes": boxes,
                "raw_label": None,
                "available": False,
                "probs": None,
                "max_confidence": None,
                "abstain_reason": f"Low lighting detected (mean luma {brightness:.1f} < 45). Observation marked unavailable.",
                "inference_ms": (time.perf_counter() - t0) * 1000.0,
                "model_used": self._model_name,
            }

        if len(boxes) == 0:
            return {
                "status": "missing_face",
                "face_count": 0,
                "brightness_mean": round(brightness, 1),
                "boxes": [],
                "raw_label": None,
                "available": False,
                "probs": None,
                "max_confidence": None,
                "abstain_reason": "No valid face detected in frame. Marked unavailable (never treated as neutral).",
                "inference_ms": (time.perf_counter() - t0) * 1000.0,
                "model_used": self._model_name,
            }

        if len(boxes) > 1:
            return {
                "status": "multi_face",
                "face_count": len(boxes),
                "brightness_mean": round(brightness, 1),
                "boxes": boxes,
                "raw_label": None,
                "available": False,
                "probs": None,
                "max_confidence": None,
                "abstain_reason": f"Multiple faces ({len(boxes)}) detected. System assumes one consenting listener; abstaining.",
                "inference_ms": (time.perf_counter() - t0) * 1000.0,
                "model_used": self._model_name,
            }

        # Single face detected — run real ONNX inference if model file is present
        if self._ort_session is None or self._ort_input_name is None:
            return {
                "status": "no_model_loaded",
                "face_count": 1,
                "brightness_mean": round(brightness, 1),
                "boxes": boxes,
                "raw_label": None,
                "available": False,
                "probs": None,
                "max_confidence": None,
                "abstain_reason": (
                    "Single face localized by OpenCV, but no trained ONNX expression classifier "
                    "is loaded. Refusing to fabricate random emotion scores."
                ),
                "inference_ms": (time.perf_counter() - t0) * 1000.0,
                "model_used": None,
            }

        b = boxes[0]
        crop = gray[b["y"] : b["y"] + b["h"], b["x"] : b["x"] + b["w"]]
        resized = cv2.resize(crop, (64, 64), interpolation=cv2.INTER_AREA).astype(np.float32)
        tensor = resized.reshape(1, 1, 64, 64)
        outputs = self._ort_session.run(None, {self._ort_input_name: tensor})
        raw_logits = np.asarray(outputs[0], dtype=np.float64).reshape(-1)
        full_probs = _softmax(raw_logits)

        if full_probs.shape[0] == len(FERPLUS_CLASSES):
            class_map = {cls_name: float(full_probs[i]) for i, cls_name in enumerate(FERPLUS_CLASSES)}
        elif full_probs.shape[0] == K:
            class_map = {cls_name: float(full_probs[i]) for i, cls_name in enumerate(EXPRESSIONS)}
        else:
            return {
                "status": "error",
                "face_count": 1,
                "brightness_mean": round(brightness, 1),
                "boxes": boxes,
                "raw_label": None,
                "available": False,
                "probs": None,
                "max_confidence": None,
                "abstain_reason": f"Unsupported model output dimension ({full_probs.shape[0]}).",
                "inference_ms": (time.perf_counter() - t0) * 1000.0,
                "model_used": self._model_name,
            }

        return self.map_raw_classifier_output(
            class_map,
            boxes=boxes,
            brightness=brightness,
            inference_ms=(time.perf_counter() - t0) * 1000.0,
            model_used=self._model_name,
        )

    @staticmethod
    def map_raw_classifier_output(
        raw_scores: dict[str, float],
        *,
        boxes: list[dict[str, int]] | None = None,
        brightness: float = 128.0,
        inference_ms: float = 0.0,
        model_used: str | None = None,
    ) -> dict[str, Any]:
        """Map multi-class classifier output to 5 target expressions OR abstain on excluded classes."""
        dominant_label = max(raw_scores, key=lambda k: raw_scores[k]).lower()
        if dominant_label in EXCLUDED_EXPRESSIONS:
            return {
                "status": "abstained_excluded",
                "face_count": len(boxes) if boxes is not None else 1,
                "brightness_mean": round(brightness, 1),
                "boxes": boxes or [],
                "raw_label": dominant_label,
                "available": False,
                "probs": None,
                "max_confidence": float(raw_scores[dominant_label]),
                "abstain_reason": (
                    f"Dominant class '{dominant_label}' is outside E={{happy, sad, angry, neutral, surprised}}. "
                    "Per manuscript Section II-B, abstaining instead of forcing a 5-way assignment."
                ),
                "inference_ms": inference_ms,
                "model_used": model_used,
                "extra_meta": {"raw_all_classes": {k: round(float(v), 4) for k, v in raw_scores.items()}},
            }

        # Re-normalize strictly over the 5 target classes only when dominant class is in target vocabulary
        target_vec = {e: max(0.0, float(raw_scores.get(e, 0.0))) for e in EXPRESSIONS}
        s = sum(target_vec.values())
        if s <= 0.0:
            return {
                "status": "abstained_excluded",
                "face_count": len(boxes) if boxes is not None else 1,
                "brightness_mean": round(brightness, 1),
                "boxes": boxes or [],
                "raw_label": dominant_label,
                "available": False,
                "probs": None,
                "max_confidence": None,
                "abstain_reason": "Zero probability mass on target expression vocabulary.",
                "inference_ms": inference_ms,
                "model_used": model_used,
            }
        norm_probs = {e: target_vec[e] / s for e in EXPRESSIONS}
        return {
            "status": "ok",
            "face_count": len(boxes) if boxes is not None else 1,
            "brightness_mean": round(brightness, 1),
            "boxes": boxes or [],
            "raw_label": dominant_label,
            "available": True,
            "probs": norm_probs,
            "max_confidence": max(norm_probs.values()),
            "abstain_reason": None,
            "inference_ms": inference_ms,
            "model_used": model_used,
            "extra_meta": {"raw_all_classes": {k: round(float(v), 4) for k, v in raw_scores.items()}},
        }


vision_pipeline = VisionPipeline()
