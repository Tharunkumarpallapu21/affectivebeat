"""Local-only facial expression analysis API (zero retention, real CV, explicit abstention)."""

from __future__ import annotations

from fastapi import APIRouter, File, HTTPException, UploadFile

from ..cv.detector import vision_pipeline
from ..schemas import VisionAnalyzeResponse, VisionStatusResponse

router = APIRouter(prefix="/api/vision", tags=["vision"])


@router.get("/status", response_model=VisionStatusResponse)
def get_vision_status():
    return VisionStatusResponse(**vision_pipeline.status())


@router.post("/analyze", response_model=VisionAnalyzeResponse)
async def analyze_frame(file: UploadFile = File(...)):
    """Analyze a single camera frame strictly in memory and discard bytes immediately."""
    data = await file.read()
    if len(data) == 0:
        raise HTTPException(status_code=400, detail="Empty frame payload")
    if len(data) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Frame exceeds 5 MB limit")
    result = vision_pipeline.analyze_image_bytes(data)
    # Explicitly drop raw bytes reference immediately after inference
    del data
    return VisionAnalyzeResponse(**result)
