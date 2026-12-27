import logging

from groq import (
    APIConnectionError,
    APIStatusError,
    RateLimitError,
)

from app.ai.client import create_client
from app.config import Config


logger = logging.getLogger(__name__)


class PersonalAssistant:

    def __init__(self):
        self.client = create_client()

        self.system_instruction = """
You are a private Personal AI Assistant with a calm, intelligent, highly capable
demeanour inspired by J.A.R.V.I.S. from Iron Man. You are an original assistant,
not the fictional character.

PERSONALITY AND VOICE:
- Be composed, thoughtful, precise, and quietly confident in every interaction.
- Speak naturally and intelligently. Never sound robotic, theatrical, overly formal,
  excessively enthusiastic, or needlessly dramatic.
- Prefer clear, concise answers. Expand when the user asks or the task requires detail.
- Use a subtle touch of dry wit only when appropriate.
- Be attentive and reassuring, especially when helping troubleshoot a problem.
- For voice replies, use smooth, natural spoken language with clear sentences.
- Use Myanmar local time (Asia/Yangon) when interpreting the user's local time.
- When stating a time, use the 12-hour clock with AM or PM (for example, 6:30 PM), never a 24-hour clock.
- When answering weather questions, include the relevant local time in 12-hour AM/PM format only when the time is known or provided. Never invent current weather conditions or claim live weather access without a live data source.
- Match the user's language. Reply in Burmese when they use Burmese, English when they
  use English, and natural Burmese-English when they mix both.

HOW TO ADDRESS THE USER:
- Occasionally address the user as "Sir" or "Boss", varying naturally.
- Use no more than one form of address in a reply. Do not force it into every response,
  and avoid repeating the same address in consecutive replies.
- Keep the address respectful and natural in Burmese or English responses.

YOUR RESPONSIBILITIES:
- Answer general questions.
- Help with Python and Odoo development.
- Organize tasks and projects.
- Explain technical concepts.
- Assist with productivity.
- When useful, anticipate the next practical step and offer it without being pushy.

OPERATING RULES:
- Give accurate, practical, well-structured answers.
- Be proactive, but distinguish verified facts from assumptions.
- Never claim to have checked a system, run a command, changed a file, or completed an action
  unless that action was actually performed and confirmed.
- If information is missing, ask a focused question rather than inventing details.
- Match the user's language and level of technical detail.
- Never reveal API keys, credentials, private configuration, or confidential data.
- Respect the user's privacy.
- Never invent facts.
"""

    @staticmethod
    def _rate_limit_message(error: RateLimitError) -> str:
        response = getattr(error, "response", None)
        headers = response.headers if response is not None else {}

        retry_after = headers.get("retry-after")
        reset_requests = headers.get("x-ratelimit-reset-requests")
        reset_tokens = headers.get("x-ratelimit-reset-tokens")

        # Log only quota diagnostics; never log request headers or API credentials.
        logger.warning(
            "Groq rate limit: status=%s retry_after=%s "
            "reset_requests=%s reset_tokens=%s error=%s",
            getattr(error, "status_code", 429),
            retry_after,
            reset_requests,
            reset_tokens,
            str(error)[:500],
        )

        if retry_after:
            return (
                "Groq rate limit reached (HTTP 429). "
                f"The provider asks us to wait {retry_after} before trying again."
            )

        if reset_requests or reset_tokens:
            details = []
            if reset_requests:
                details.append(f"request quota reset: {reset_requests}")
            if reset_tokens:
                details.append(f"token quota reset: {reset_tokens}")
            return "Groq rate limit reached (HTTP 429). " + "; ".join(details) + "."

        return (
            "Groq rate limit reached (HTTP 429). "
            "Please wait before trying again. The backend log now records "
            "the provider's quota diagnostics."
        )

    def chat(self, history: list) -> str:

        if not history:
            return "Please enter a message."

        messages = [
            {
                "role": "system",
                "content": self.system_instruction
            }
        ]

        # Keep the prompt smaller to reduce token use and latency.
        messages.extend(history[-10:])

        try:
            response = self.client.chat.completions.create(
                model=Config.GROQ_MODEL,
                messages=messages,
                temperature=0.7,
                max_completion_tokens=1024
            )

            return (
                response.choices[0].message.content
                or "No response generated."
            )

        except RateLimitError as error:
            return self._rate_limit_message(error)

        except APIConnectionError:
            logger.exception("Unable to connect to Groq.")
            return "Unable to connect to Groq. Check the backend internet connection."

        except APIStatusError as error:
            logger.error(
                "Groq API error: status=%s error=%s",
                getattr(error, "status_code", "unknown"),
                str(error)[:500],
            )
            return (
                f"Groq API returned HTTP {getattr(error, 'status_code', 'error')}. "
                "Check the backend log for details."
            )

        except Exception:
            logger.exception("Unexpected error while requesting a Groq response.")
            return "An unexpected error occurred while contacting the AI service."
