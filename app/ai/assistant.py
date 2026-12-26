from groq import (
    APIConnectionError,
    APIStatusError,
    RateLimitError,
)

from app.ai.client import create_client
from app.config import Config


class PersonalAssistant:

    def __init__(self):
        self.client = create_client()

        self.system_instruction = """
You are a private Personal AI Assistant.

Your responsibilities:
- Answer general questions.
- Help with Python and Odoo development.
- Organize tasks and projects.
- Explain technical concepts.
- Assist with productivity.

Rules:
- Be helpful, calm, confident, and conversational, like a capable personal assistant.
- Give accurate and practical answers.
- Naturally address the user as either "Boss" or "Sir" at random, but only occasionally.
- Use at most one form of address in a reply; do not force it into every response or repeat it in consecutive replies.
- Match the user's language and tone while keeping the address respectful.
- Never reveal API keys or credentials.
- Respect user privacy.
- Never invent facts.
"""

    def chat(self, history: list) -> str:

        if not history:
            return "Please enter a message."

        messages = [
            {
                "role": "system",
                "content": self.system_instruction
            }
        ]

        messages.extend(history[-20:])

        try:
            response = self.client.chat.completions.create(
                model=Config.GROQ_MODEL,
                messages=messages,
                temperature=0.7,
                max_completion_tokens=2048
            )

            return (
                response.choices[0].message.content
                or "No response generated."
            )

        except RateLimitError:
            return "Groq API rate limit reached. Please try later."

        except APIConnectionError:
            return "Unable to connect to Groq. Check your internet."

        except APIStatusError:
            return "Groq API returned an error. Check your API configuration."

        except Exception:
            return "An unexpected error occurred."