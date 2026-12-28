import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / ".env", override=False)


class Config:
    GROQ_API_KEY = os.getenv("GROQ_API_KEY")
    GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-20b")
    SECRET_KEY = os.getenv("SECRET_KEY")
    MOBILE_API_TOKEN = os.getenv("MOBILE_API_TOKEN")
    WEB_UI_USERNAME = os.getenv("JARVIS_WEB_USERNAME", "jarvis")
    WEB_UI_PASSWORD = os.getenv("JARVIS_WEB_PASSWORD")
    YOUTUBE_API_KEY = os.getenv("YOUTUBE_API_KEY")
    TELEGRAM_API_ID = os.getenv("TELEGRAM_API_ID")
    TELEGRAM_API_HASH = os.getenv("TELEGRAM_API_HASH")
    TELEGRAM_PHONE = os.getenv("TELEGRAM_PHONE")
    GOOGLE_OAUTH_CLIENT_FILE = os.getenv(
        "GOOGLE_OAUTH_CLIENT_FILE",
        str(BASE_DIR / "instance" / "google_oauth_client.json"),
    )
    GOOGLE_OAUTH_REDIRECT_URI = os.getenv(
        "GOOGLE_OAUTH_REDIRECT_URI",
        "http://127.0.0.1:8000/api/gmail/callback",
    )

    @classmethod
    def validate(cls):
        if not cls.GROQ_API_KEY:
            raise ValueError("GROQ_API_KEY is missing.")
        if not cls.SECRET_KEY:
            raise ValueError("SECRET_KEY is missing.")
