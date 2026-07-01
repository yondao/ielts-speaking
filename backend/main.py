"""IELTS Speaking Practice -- FastAPI Backend (serves frontend + API)."""

import os
import socket
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

load_dotenv()

from services.examiner import Examiner
from services.stt import SpeechToText
from routers import chat, speech

DEEPSEEK_API_KEY = os.getenv("DEEPSEEK_API_KEY", "")

examiner = Examiner(api_key=DEEPSEEK_API_KEY)
stt = SpeechToText()

app = FastAPI(title="IELTS Speaking Practice")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# API routes first (take precedence over static files)
app.include_router(chat.router)
app.include_router(speech.router)


@app.get("/api/health")
async def health():
    return {"status": "ok"}


# Serve frontend static files (must be last)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FRONTEND_DIR = os.path.join(BASE_DIR, "..", "frontend", "renderer")
FRONTEND_DIR = os.path.normpath(FRONTEND_DIR)

if not os.path.isdir(FRONTEND_DIR):
    raise RuntimeError(f"Frontend directory not found: {FRONTEND_DIR}")

app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="static")


def get_local_ip() -> str:
    """Get LAN IP address."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


if __name__ == "__main__":
    import uvicorn

    local_ip = get_local_ip()
    print(f"\n{'='*50}")
    print(f"  IELTS 口语陪练已启动!")
    print(f"  电脑访问: http://127.0.0.1:8000")
    print(f"  手机访问: http://{local_ip}:8000")
    print(f"  (手机和电脑需在同一WiFi下)")
    print(f"{'='*50}\n")

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
