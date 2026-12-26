import asyncio
import re

import edge_tts


class VoiceService:
    """Generate a calm British English neural voice for the assistant."""

    VOICE = "en-GB-RyanNeural"

    @classmethod
    def generate(cls, text):
        clean_text = re.sub(r"\s+", " ", text).strip()
        if not clean_text:
            raise ValueError("Speech text is empty.")

        async def synthesize():
            communicator = edge_tts.Communicate(
                clean_text,
                cls.VOICE,
                rate="-5%",
                pitch="-2Hz",
            )
            audio = bytearray()
            async for chunk in communicator.stream():
                if chunk.get("type") == "audio":
                    audio.extend(chunk.get("data", b""))
            return bytes(audio)

        return asyncio.run(synthesize())
