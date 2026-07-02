"""Speech-to-text using local faster-whisper (optional — browser STT is primary)."""

import os
import tempfile

os.environ.setdefault("HF_ENDPOINT", "https://huggingface.co")


class SpeechToText:
    def __init__(self):
        self._model = None
        self._available = None  # None = not checked yet

    @property
    def available(self) -> bool:
        if self._available is None:
            try:
                import faster_whisper  # noqa: F401
                self._available = True
            except ImportError:
                self._available = False
        return self._available

    @property
    def model(self):
        if not self.available:
            return None
        if self._model is None:
            from faster_whisper import WhisperModel
            self._model = WhisperModel("tiny", device="cpu", compute_type="int8")
        return self._model

    def transcribe_bytes(self, audio_bytes: bytes) -> str:
        if not self.available:
            raise RuntimeError("faster-whisper not installed. Use browser STT instead.")
        tmp = tempfile.NamedTemporaryFile(suffix=".webm", delete=False)
        try:
            tmp.write(audio_bytes)
            tmp.close()
            segments, _ = self.model.transcribe(tmp.name, beam_size=10)
            text = " ".join(seg.text for seg in segments)
            return text.strip()
        finally:
            os.unlink(tmp.name)
