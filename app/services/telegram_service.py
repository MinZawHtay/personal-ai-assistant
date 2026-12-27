"""Personal Telegram account integration using a local Telethon session."""

import asyncio
import re
import threading
from urllib.parse import parse_qs, urlparse

import requests
from collections import deque

from telethon import TelegramClient, events, functions, utils

from app.config import BASE_DIR, Config


class TelegramInboxService:
    # Only chats explicitly included in these Telegram folders are monitored.
    ALLOWED_FOLDER_NAMES = {"personal", "umg"}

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
        self._allowed_peer_ids = set()
        self._peer_folders = {}
        self._matched_folders = []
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

    async def _load_allowed_folders(self):
        """Build an allow-list from the selected custom Telegram folders."""
        response = await self._client(functions.messages.GetDialogFiltersRequest())
        allowed_peer_ids = set()
        peer_folders = {}
        matched_folders = []

        for dialog_filter in getattr(response, "filters", []):
            title = getattr(dialog_filter, "title", "")
            title = getattr(title, "text", title)
            folder_name = str(title).strip().casefold()
            if folder_name not in self.ALLOWED_FOLDER_NAMES:
                continue

            matched_folders.append(str(title).strip())
            included = list(getattr(dialog_filter, "include_peers", []) or [])
            included.extend(getattr(dialog_filter, "pinned_peers", []) or [])
            excluded = list(getattr(dialog_filter, "exclude_peers", []) or [])

            folder_peer_ids = set()
            for peer in included:
                try:
                    folder_peer_ids.add(utils.get_peer_id(peer))
                except (TypeError, ValueError):
                    continue
            for peer in excluded:
                try:
                    folder_peer_ids.discard(utils.get_peer_id(peer))
                except (TypeError, ValueError):
                    continue
            allowed_peer_ids.update(folder_peer_ids)
            for peer_id in folder_peer_ids:
                peer_folders.setdefault(peer_id, []).append(str(title).strip())

        self._allowed_peer_ids = allowed_peer_ids
        self._peer_folders = peer_folders
        self._matched_folders = matched_folders

    async def _connect(self):
        try:
            self._client = TelegramClient(
                str(self.session_path),
                int(self.api_id),
                self.api_hash,
            )
            await self._client.connect()
            if not await self._client.is_user_authorized():
                self._status = "login_required"
                self._error = "Run python scripts/telegram_login.py to authorize this account."
                await self._client.disconnect()
                return

            # Fail closed: do not monitor any chats unless both requested folders
            # can be found and their explicitly included peers can be loaded.
            await self._load_allowed_folders()
            self._client.add_event_handler(
                self._on_new_message,
                events.NewMessage(incoming=True),
            )
            self._status = "connected"
            self._error = None
        except Exception as exc:
            self._status = "error"
            self._error = str(exc)
            if self._client and self._client.is_connected():
                await self._client.disconnect()

    @staticmethod
    def _youtube_metadata_from_text(text):
        """Resolve YouTube links to safe display metadata using YouTube oEmbed."""
        videos = []
        seen_ids = set()
        for candidate in (text or "").split():
            url = candidate.strip("<>\"'").rstrip(".,!?;:)]}")
            if not url.lower().startswith(("https://", "http://")):
                continue
            try:
                parsed = urlparse(url)
                host = (parsed.hostname or "").lower()
                if host not in {"youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtu.be"}:
                    continue
                video_id = ""
                if host.endswith("youtu.be"):
                    video_id = parsed.path.strip("/").split("/")[0]
                elif parsed.path == "/watch":
                    video_id = parse_qs(parsed.query).get("v", [""])[0]
                elif parsed.path.startswith(("/shorts/", "/embed/", "/live/")):
                    parts = parsed.path.strip("/").split("/")
                    video_id = parts[1] if len(parts) > 1 else ""
                if not video_id or video_id in seen_ids or not re.fullmatch("[A-Za-z0-9_-]{6,}", video_id):
                    continue
                canonical_url = "https://www.youtube.com/watch?v=" + video_id
                response = requests.get("https://www.youtube.com/oembed", params={"url": canonical_url, "format": "json"}, timeout=5)
                response.raise_for_status()
                metadata = response.json()
                videos.append({
                    "video_id": video_id,
                    "title": str(metadata.get("title") or "YouTube video")[:300],
                    "channel": str(metadata.get("author_name") or "Unknown channel")[:160],
                    "thumbnail": str(metadata.get("thumbnail_url") or ""),
                    "youtube_url": canonical_url,
                })
                seen_ids.add(video_id)
                if len(videos) >= 3:
                    break
            except (requests.RequestException, ValueError, TypeError):
                continue
        return videos

    async def _on_new_message(self, event):
        try:
            if int(event.chat_id) not in self._allowed_peer_ids:
                return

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
                "folders": self._folders_for_peer(int(event.chat_id)),
                "youtube_videos": await asyncio.to_thread(self._youtube_metadata_from_text, event.raw_text or ""),
            }
            with self._lock:
                self._messages.append(item)
        except Exception:
            # A malformed update must not stop the listener.
            return

    def _folders_for_peer(self, peer_id):
        return list(self._peer_folders.get(peer_id, []))

    def status(self):
        return {
            "status": self._status,
            "configured": bool(self.api_id and self.api_hash),
            "error": self._error,
            "monitored_folders": self._matched_folders,
            "monitored_chat_count": len(self._allowed_peer_ids),
        }

    def drain_messages(self):
        with self._lock:
            items = list(self._messages)
            self._messages.clear()
        return items

    async def _send_message(self, chat_id, text, reply_to=None):
        if not self._client or not await self._client.is_user_authorized():
            raise RuntimeError("Telegram is not connected.")
        if int(chat_id) not in self._allowed_peer_ids:
            raise RuntimeError("Replies are restricted to chats in Personal or UMG folders.")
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
