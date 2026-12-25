
import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / ".env", override=False)


class Config:
    GROQ_API_KEY = os.getenv("GROQ_API_KEY")
    GROQ_MODEL = os.getenv(
        "GROQ_MODEL",
        "openai/gpt-oss-20b"
    )
    SECRET_KEY = os.getenv("SECRET_KEY")
    YOUTUBE_API_KEY = os.getenv("YOUTUBE_API_KEY")

    @classmethod
    def validate(cls):
        if not cls.GROQ_API_KEY:
            raise ValueError("GROQ_API_KEY is missing.")

        if not cls.SECRET_KEY:
            raise ValueError("SECRET_KEY is missing.")
