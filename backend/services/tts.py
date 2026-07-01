"""Text-to-speech using Edge TTS (free, high quality)."""

import asyncio
import tempfile
import os
import uuid
import edge_tts


VOICE = "en-US-JennyNeural"


async def synthesize(text: str, output_dir: str = None) -> str:
    if output_dir is None:
        output_dir = tempfile.gettempdir()

    filename = f"tts_{uuid.uuid4().hex[:8]}.mp3"
    output_path = os.path.join(output_dir, filename)

    communicate = edge_tts.Communicate(text, VOICE)
    await communicate.save(output_path)

    return output_path
