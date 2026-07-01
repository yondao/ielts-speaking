"""Chat API routes for IELTS speaking sessions."""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/chat", tags=["chat"])


class StartRequest(BaseModel):
    session_id: str
    mode: str  # free_talk, part1, part2, part3
    level: int = Field(default=2, ge=1, le=4)  # 1-4 difficulty


class MessageRequest(BaseModel):
    session_id: str
    mode: str
    level: int = Field(default=2, ge=1, le=4)
    text: str


class ChatResponse(BaseModel):
    reply_en: str
    reply_cn: str = ""
    feedback: str = ""


def get_examiner():
    from main import examiner
    return examiner


@router.post("/start", response_model=ChatResponse)
async def start_session(req: StartRequest):
    if req.mode not in ("part1", "part2", "part3", "free_talk"):
        raise HTTPException(400, "Invalid mode. Use: free_talk, part1, part2, part3")
    examiner = get_examiner()
    result = examiner.start_session(req.session_id, req.mode, req.level)
    return ChatResponse(**result)


@router.post("/message", response_model=ChatResponse)
async def send_message(req: MessageRequest):
    examiner = get_examiner()
    result = examiner.send_message(req.session_id, req.mode, req.level, req.text)
    return ChatResponse(**result)


@router.post("/end")
async def end_session(req: StartRequest):
    examiner = get_examiner()
    examiner.end_session(req.session_id)
    return {"status": "ok"}
