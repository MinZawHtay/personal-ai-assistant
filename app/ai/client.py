from groq import Groq
from app.config import Config


def create_client():
    Config.validate()

    return Groq(
        api_key=Config.GROQ_API_KEY,
        timeout=60.0,
        # Do not automatically repeat 429 requests; surface quota/reset details instead.
        max_retries=0
    )
