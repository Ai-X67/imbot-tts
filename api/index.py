# IMBOT TTS Engine v3.0 — POST/GET + Edge TTS Auto-Retry + Google TTS Fallback + Exact Content-Length

import asyncio
import json
import re
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler
import edge_tts

VOICE_MAP = {
    "pradeep": "bn-BD-PradeepNeural",
    "nabanita": "bn-BD-NabanitaNeural",
    "bashkar": "bn-IN-BashkarNeural",
    "tanishaa": "bn-IN-TanishaaNeural",
}


def resolve_voice(v):
    key = str(v or "pradeep").strip()
    if not key:
        return "bn-BD-PradeepNeural"
    low = key.lower()
    if low in VOICE_MAP:
        return VOICE_MAP[low]
    if "-Neural" in key or "Neural" in key:
        return key
    return "bn-BD-PradeepNeural"


def sanitize_param(val, default_val):
    s = str(val or "").strip()
    if not s:
        return default_val
    if s[0].isdigit():
        s = "+" + s
    s = s.replace(" ", "+")
    return s


def clean_tts_text(raw):
    text = str(raw or "").strip()
    while text.startswith("["):
        end_idx = text.find("]")
        if end_idx == -1 or end_idx > 80:
            break
        text = text[end_idx + 1 :].strip()
    text = re.sub(r"[*`#_\"]+", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:1200]


async def _edge_synth_once(text, voice, rate, pitch):
    comm = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
    chunks = []
    async for item in comm.stream():
        if item.get("type") == "audio":
            data = item.get("data")
            if data:
                chunks.append(data)
    return b"".join(chunks)


def synthesize_edge(text, voice, rate, pitch):
    for attempt in range(2):
        loop = asyncio.new_event_loop()
        try:
            asyncio.set_event_loop(loop)
            audio = loop.run_until_complete(
                asyncio.wait_for(_edge_synth_once(text, voice, rate, pitch), timeout=8.5)
            )
            if audio and len(audio) > 250:
                return audio
        except Exception:
            pass
        finally:
            try:
                loop.close()
            except Exception:
                pass
    return b""


def split_for_google_tts(text, max_chars=170):
    parts = []
    cur = text.strip()
    while len(cur) > max_chars:
        window = cur[:max_chars]
        cut = -1
        for sep in ["।", "?", "!", ",", ";", " "]:
            pos = window.rfind(sep)
            if pos >= 40:
                cut = pos + 1
                break
        if cut == -1:
            cut = max_chars
        parts.append(cur[:cut].strip())
        cur = cur[cut:].strip()
    if cur:
        parts.append(cur)
    return parts


def synthesize_google_fallback(text):
    out = bytearray()
    chunks = split_for_google_tts(text, 170)
    for part in chunks:
        q = urllib.parse.quote(part, safe="")
        url = f"https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=bn&q={q}"
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                "Referer": "https://translate.google.com/",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=5.5) as resp:
                if resp.status == 200:
                    data = resp.read()
                    if data:
                        out.extend(data)
        except Exception:
            return b""
    return bytes(out)


class handler(BaseHTTPRequestHandler):
    def _send_cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")

    def _send_json(self, status_code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self._send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _handle_tts(self, text, voice_raw, rate_raw, pitch_raw):
        cleaned = clean_tts_text(text)
        if not cleaned:
            self._send_json(
                200,
                {
                    "ok": True,
                    "status": "IMBOT TTS Online",
                    "version": "3.0",
                    "engines": ["edge", "google-fallback"],
                },
            )
            return

        voice = resolve_voice(voice_raw)
        rate = sanitize_param(rate_raw, "+0%")
        pitch = sanitize_param(pitch_raw, "+0Hz")

        engine = "edge"
        audio = synthesize_edge(cleaned, voice, rate, pitch)

        if not audio:
            engine = "google"
            audio = synthesize_google_fallback(cleaned)

        if not audio:
            self._send_json(502, {"ok": False, "error": "All TTS engines failed"})
            return

        self.send_response(200)
        self._send_cors_headers()
        self.send_header("Content-Type", "audio/mpeg")
        self.send_header("Content-Length", str(len(audio)))
        self.send_header("X-TTS-Engine", engine)
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(audio)

    def do_OPTIONS(self):
        self.send_response(200)
        self._send_cors_headers()
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        text = qs.get("text", [""])[0]
        voice = qs.get("voice", ["pradeep"])[0]
        rate = qs.get("rate", ["+0%"])[0]
        pitch = qs.get("pitch", ["+0Hz"])[0]
        self._handle_tts(text, voice, rate, pitch)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        voice = qs.get("voice", ["pradeep"])[0]
        rate = qs.get("rate", ["+0%"])[0]
        pitch = qs.get("pitch", ["+0Hz"])[0]
        text = qs.get("text", [""])[0]

        content_len = int(self.headers.get("Content-Length", "0") or "0")
        if content_len > 0:
            raw_bytes = self.rfile.read(min(content_len, 16384))
            raw_str = raw_bytes.decode("utf-8", errors="ignore").strip()
            ctype = str(self.headers.get("Content-Type", "")).lower()
            if "json" in ctype or raw_str.startswith("{"):
                try:
                    data = json.loads(raw_str)
                    if isinstance(data, dict):
                        text = data.get("text", text)
                        voice = data.get("voice", voice)
                        rate = data.get("rate", rate)
                        pitch = data.get("pitch", pitch)
                except Exception:
                    if not text:
                        text = raw_str
            elif raw_str:
                text = raw_str

        self._handle_tts(text, voice, rate, pitch)
