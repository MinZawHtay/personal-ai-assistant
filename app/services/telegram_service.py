"""Personal Telegram account integration using a local Telethon session."""

import asyncio
import os
import threading
from collections import deque
from pathlib import Path

from telethon import TelegramClient, events

from app.config import BASE_DIR, Config


class TelegramInboxService:
    def __init__(self):
        self.api_id = Config.TELEGRAM_API_ID
        self.api_hash = Config.TELEGRAM_API_HASH
        self.session_path = BASE_DIR / "instance" / "telegram_user"
        self.session_path.parent.mkdir(parents=True, exist_ok=True)
        self._loop = None
        self._thread = None
        self._client = None
        self._lock = threading.Lock()
        self._messages = deque(maxlen=100)
        self._status = "not_configured"
        self._error = None

    def start(self):
        if not self.api_id or not self.api_hash:
            self._status = "not_configured"
            return
        if self._thread and self._thread.is_alive():
            return
        self._thread = threading.Thread(
            target=self._run_loop,
            name="telegram-inbox",
            daemon=True,
        )
        self._thread.start()

    def _run_loop(self):
        self._loop = asyncio.new_event_loop()
        asyncio.set_event_loop(self._loop)
        self._loop.run_until_complete(self._connect())
        if self._status == "connected":
            self._loop.run_forever()
        else:
            self._loop.close()

    async def _connect(self):
        try:
            self._client = TelegramClient(
                str(self.session_path),
                int(self.api_id),
                self.api_hash,
            )
            self._client.add_event_handler(
                self._on_new_message,
                events.NewMessage(incoming=True),
            )
            await self._client.connect()
            if not await self._client.is_user_authorized():
                self._status = "login_required"
                self._error = "Run python scripts/telegram_login.py to authorize this account."
                await self._client.disconnect()
                return
            self._status = "connected"
            self._error = None
        except Exception as exc:
            self._status = "error"
            self._error = str(exc)

    async def _on_new_message(self, event):
        try:
            sender = await event.get_sender()
            first = getattr(sender, "first_name", "") or ""
            last = getattr(sender, "last_name", "") or ""
            username = getattr(sender, "username", None)
            display_name = " ".join(part for part in (first, last) if part)
            if not display_name:
                display_name = username or "Unknown sender"
            item = {
                "chat_id": int(event.chat_id),
                "message_id": int(event.id),
                "sender_id": int(getattr(sender, "id", 0) or 0),
                "sender_name": display_name,
                "username": username,
                "text": event.raw_text or "[Media message]",
                "date": event.message.date.isoformat(),
            }
            with self._lock:
                self._messages.append(item)
        except Exception:
            # A malformed update must not stop the listener.
            return

    def status(self):
        return {
            "status": self._status,
            "configured": bool(self.api_id and self.api_hash),
            "error": self._error,
        }

    def drain_messages(self):
        with self._lock:
            items = list(self._messages)
            self._messages.clear()
        return items

    async def _send_message(self, chat_id, text, reply_to=None):
        if not self._client or not await self._client.is_user_authorized():
            raise RuntimeError("Telegram is not connected.")
        await self._client.send_message(
            int(chat_id),
            text,
            reply_to=int(reply_to) if reply_to else None,
        )

    def send_reply(self, chat_id, text, reply_to=None):
        if self._status != "connected" or not self._loop:
            raise RuntimeError("Telegram is not connected.")
        future = asyncio.run_coroutine_threadsafe(
            self._send_message(chat_id, text, reply_to),
            self._loop,
        )
        future.result(timeout=30)
        return {"status": "sent"}
