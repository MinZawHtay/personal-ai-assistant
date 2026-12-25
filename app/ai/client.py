from groq import Groq
from app.config import Config


def create_client():
    Config.validate()

    return Groq(
        api_key=Config.GROQ_API_KEY,
        timeout=60.0,
        max_retries=2
    )