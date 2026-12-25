import uuid
from threading import Lock

from app.ai.assistant import PersonalAssistant


class ConversationService:

    def __init__(self):
        self.assistant = PersonalAssistant()
        self.histories = {}
        self.lock = Lock()

    def send_message(self, session_id, message):

        with self.lock:
            history = self.histories.setdefault(
                session_id, []
            )

            history.append({
                "role": "user",
                "content": message
            })

            response = self.assistant.chat(history)

            history.append({
                "role": "assistant",
                "content": response
            })

            self.histories[session_id] = history[-40:]

            return response

    def create_session(self):
        return str(uuid.uuid4())

    def delete_session(self, session_id):
        with self.lock:
            self.histories.pop(session_id, None)
