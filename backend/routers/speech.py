"""Speech API routes for STT and TTS."""

import os
from fastapi import APIRouter, HTTPException, UploadFile, File, Form
from fastapi.responses import FileResponse
from services.tts import synthesize

router = APIRouter(prefix="/api/speech", tags=["speech"])


@router.post("/transcribe")
async def transcribe(file: UploadFile = File(...)):
    try:
        from main import stt
        if not stt.available:
            raise HTTPException(503, "Server STT not available. Browser speech recognition is used instead.")
        audio_bytes = await file.read()
        text = stt.transcribe_bytes(audio_bytes)
        return {"text": text}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Transcription failed: {str(e)}")


@router.post("/synthesize")
async def synthesize_speech(text: str = Form(...)):
    try:
        audio_path = await synthesize(text)
        return FileResponse(
            audio_path,
            media_type="audio/mpeg",
            filename=os.path.basename(audio_path),
            background=lambda: os.remove(audio_path) if os.path.exists(audio_path) else None,
        )
    except Exception as e:
        raise HTTPException(500, f"Synthesis failed: {str(e)}")
