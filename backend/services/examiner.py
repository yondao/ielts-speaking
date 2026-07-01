"""IELTS examiner service using DeepSeek API (OpenAI-compatible)."""

import re
from openai import OpenAI
from prompts.ielts_prompts import get_system_prompt

DEEPSEEK_BASE = "https://api.deepseek.com"
DEEPSEEK_MODEL = "deepseek-chat"


def _parse_tags(text: str, tag: str) -> tuple[str, str]:
    """Extract content between [TAG]...[/TAG], return (clean_text, tag_content)."""
    pattern = rf"\s*\[{tag}\](.*?)\[/{tag}\]"
    match = re.search(pattern, text, re.DOTALL)
    if match:
        content = match.group(1).strip()
        clean = re.sub(pattern, "", text, flags=re.DOTALL).strip()
        return clean, content
    return text.strip(), ""


def split_reply(text: str) -> dict:
    """Split AI reply into english, chinese, and feedback parts."""
    # Extract [FEEDBACK] first
    after_fb, feedback = _parse_tags(text, "FEEDBACK")
    # Then extract [CN]
    en, cn = _parse_tags(after_fb, "CN")
    return {"reply_en": en, "reply_cn": cn, "feedback": feedback}


class Examiner:
    def __init__(self, api_key: str):
        self.api_key = api_key
        self._client = None
        self.conversations: dict[str, list[dict]] = {}

    @property
    def client(self):
        if self._client is None:
            self._client = OpenAI(api_key=self.api_key, base_url=DEEPSEEK_BASE)
        return self._client

    def start_session(self, session_id: str, mode: str, level: int) -> dict:
        system_prompt = get_system_prompt(mode, level)
        self.conversations[session_id] = []
        return self._chat(session_id, system_prompt, "")

    def send_message(self, session_id: str, mode: str, level: int, user_text: str) -> dict:
        system_prompt = get_system_prompt(mode, level)
        return self._chat(session_id, system_prompt, user_text)

    def _chat(self, session_id: str, system: str, user_text: str) -> dict:
        if session_id not in self.conversations:
            self.conversations[session_id] = []

        if user_text.strip():
            self.conversations[session_id].append({"role": "user", "content": user_text})

        msgs = [{"role": "system", "content": system}] + self.conversations[session_id].copy()

        if not self.conversations[session_id]:
            msgs.append({"role": "user", "content": "Hello"})

        response = self.client.chat.completions.create(
            model=DEEPSEEK_MODEL,
            max_tokens=400,
            temperature=0.8,
            messages=msgs,
        )

        raw = response.choices[0].message.content
        self.conversations[session_id].append({"role": "assistant", "content": raw})
        return split_reply(raw)

    def end_session(self, session_id: str) -> None:
        self.conversations.pop(session_id, None)

    def get_history(self, session_id: str) -> list[dict]:
        return self.conversations.get(session_id, [])
