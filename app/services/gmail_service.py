"""Read-only Gmail access for LinkedIn notification emails."""

import base64
import html
import json
import os
import re
import threading
from email import message_from_bytes
from email.header import decode_header, make_header
from pathlib import Path

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build

from app.config import BASE_DIR, Config


GMAIL_SCOPES = ["https://www.googleapis.com/auth/gmail.readonly"]
LINKEDIN_QUERY = "from:(linkedin.com) newer_than:14d"


class GmailNotificationService:
    """Fetch LinkedIn notification emails without modifying the mailbox."""

    def __init__(self):
        self.instance_dir = BASE_DIR / "instance"
        self.instance_dir.mkdir(parents=True, exist_ok=True)
        self.client_file = Path(Config.GOOGLE_OAUTH_CLIENT_FILE)
        self.token_file = self.instance_dir / "gmail_token.json"
        self.seen_file = self.instance_dir / "gmail_seen_ids.json"
        self._lock = threading.Lock()
        self._seen_ids, self._baseline_initialized = self._load_seen_state()

    def _load_seen_state(self):
        try:
            data = json.loads(self.seen_file.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return set(data.get("ids", [])), bool(data.get("initialized"))
            if isinstance(data, list):
                return set(data), bool(data)
        except (OSError, ValueError, TypeError):
            pass
        return set(), False

    def _save_seen_ids(self):
        temp_file = self.seen_file.with_suffix(".tmp")
        temp_file.write_text(
            json.dumps({
                "initialized": self._baseline_initialized,
                "ids": sorted(self._seen_ids),
            }),
            encoding="utf-8",
        )
        os.chmod(temp_file, 0o600)
        temp_file.replace(self.seen_file)

    def _save_credentials(self, credentials):
        self.token_file.write_text(credentials.to_json(), encoding="utf-8")
        os.chmod(self.token_file, 0o600)

    def _credentials(self):
        if not self.token_file.exists():
            return None
        try:
            credentials = Credentials.from_authorized_user_file(
                str(self.token_file),
                GMAIL_SCOPES,
            )
            if credentials.expired and credentials.refresh_token:
                credentials.refresh(Request())
                self._save_credentials(credentials)
            return credentials if credentials.valid else None
        except Exception:
            return None

    def status(self):
        return {
            "configured": self.client_file.is_file(),
            "connected": self._credentials() is not None,
            "scope": "gmail.readonly",
        }

    def build_authorization_url(self, redirect_uri, state=None):
        if not self.client_file.is_file():
            raise FileNotFoundError(
                "Google OAuth client file is missing. Place your downloaded "
                "OAuth client JSON at instance/google_oauth_client.json."
            )
        flow = Flow.from_client_secrets_file(
            str(self.client_file),
            scopes=GMAIL_SCOPES,
            state=state,
        )
        flow.redirect_uri = redirect_uri
        authorization_url, returned_state = flow.authorization_url(
            access_type="offline",
            include_granted_scopes="true",
            prompt="consent",
        )
        return authorization_url, returned_state, flow.code_verifier

    def complete_authorization(
        self, redirect_uri, state, authorization_response, code_verifier
    ):
        flow = Flow.from_client_secrets_file(
            str(self.client_file),
            scopes=GMAIL_SCOPES,
            state=state,
        )
        flow.redirect_uri = redirect_uri
        if not code_verifier:
            raise RuntimeError(
                "Google OAuth code verifier is missing. Please restart Gmail connection."
            )
        flow.code_verifier = code_verifier
        flow.fetch_token(authorization_response=authorization_response)
        credentials = flow.credentials
        if not credentials.has_scopes(GMAIL_SCOPES):
            raise RuntimeError("Google did not grant the required read-only Gmail scope.")
        self._save_credentials(credentials)
        self._initialize_baseline(credentials)
        return True

    def _gmail(self, credentials):
        return build(
            "gmail",
            "v1",
            credentials=credentials,
            cache_discovery=False,
        )

    def _initialize_baseline(self, credentials):
        """Record existing LinkedIn emails so only subsequent notifications alert."""
        gmail = self._gmail(credentials)
        response = gmail.users().messages().list(
            userId="me",
            q=LINKEDIN_QUERY,
            maxResults=100,
        ).execute()
        with self._lock:
            self._seen_ids.update(
                item["id"] for item in response.get("messages", [])
            )
            self._baseline_initialized = True
            self._save_seen_ids()

    @staticmethod
    def _decode_header(value):
        if not value:
            return ""
        try:
            return str(make_header(decode_header(value)))
        except Exception:
            return str(value)

    @staticmethod
    def _decode_part(part):
        payload = part.get_payload(decode=True)
        if payload is None:
            return ""
        charset = part.get_content_charset() or "utf-8"
        try:
            return payload.decode(charset, errors="replace")
        except LookupError:
            return payload.decode("utf-8", errors="replace")

    @classmethod
    def _extract_body(cls, message):
        plain_parts = []
        html_parts = []

        if message.is_multipart():
            for part in message.walk():
                if part.get_content_maintype() == "multipart":
                    continue
                if part.get_content_disposition() == "attachment":
                    continue
                content = cls._decode_part(part)
                if part.get_content_type() == "text/plain":
                    plain_parts.append(content)
                elif part.get_content_type() == "text/html":
                    html_parts.append(content)
        else:
            content = cls._decode_part(message)
            if message.get_content_type() == "text/html":
                html_parts.append(content)
            else:
                plain_parts.append(content)

        if plain_parts:
            body = "\n".join(plain_parts)
        else:
            body = "\n".join(html_parts)
            body = re.sub(r"(?is)<(script|style).*?>.*?</\1>", " ", body)
            body = re.sub(r"(?s)<[^>]+>", " ", body)
            body = html.unescape(body)
        return re.sub(r"[ \t]+", " ", body).strip()[:6000]

    @staticmethod
    def _decode_gmail_data(data):
        if not data:
            return ""
        decoded = base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))
        return decoded.decode("utf-8", errors="replace")

    @classmethod
    def _extract_gmail_payload(cls, payload):
        plain_parts = []
        html_parts = []

        def walk(part):
            mime_type = part.get("mimeType", "")
            data = part.get("body", {}).get("data")
            if data:
                content = cls._decode_gmail_data(data)
                if mime_type == "text/plain":
                    plain_parts.append(content)
                elif mime_type == "text/html":
                    html_parts.append(content)
            for child in part.get("parts", []) or []:
                walk(child)

        walk(payload or {})
        html_source = "\n".join(html_parts)
        linked_urls = re.findall(
            r'(?is)<a\b[^>]*href=["\']([^"\']+)["\'][^>]*>',
            html_source,
        )
        if plain_parts:
            return "\n".join(plain_parts + linked_urls)
        body = html_source
        body = re.sub(r'(?is)<a\b[^>]*href=["\']([^"\']+)["\'][^>]*>', r' \1 ', body)
        body = re.sub(r"(?is)<(script|style).*?>.*?</\1>", " ", body)
        body = re.sub(r"(?s)<[^>]+>", " ", body)
        return html.unescape(body)

    def _parse_message(self, raw):
        headers = {
            item.get("name", "").lower(): item.get("value", "")
            for item in raw.get("payload", {}).get("headers", [])
        }
        subject = self._decode_header(headers.get("subject", ""))
        sender = self._decode_header(headers.get("from", ""))
        date = self._decode_header(headers.get("date", ""))
        body = self._extract_gmail_payload(raw.get("payload", {}))
        if not body:
            body = raw.get("snippet", "")

        combined = subject + "\n" + body
        profile_match = re.search(
            r"https?://(?:www\.)?linkedin\.com/in/[A-Za-z0-9_%.-]+/?",
            combined,
            re.IGNORECASE,
        )
        return {
            "message_id": raw.get("id"),
            "thread_id": raw.get("threadId"),
            "subject": subject[:500],
            "sender": sender[:300],
            "date": date[:200],
            "snippet": raw.get("snippet", "")[:1000],
            "body": re.sub(r"[ \t]+", " ", body).strip()[:6000],
            "profile_url": profile_match.group(0) if profile_match else None,
        }

    def fetch_new_notifications(self, limit=15):
        credentials = self._credentials()
        if credentials is None:
            return {"status": "disconnected", "messages": []}

        gmail = self._gmail(credentials)
        response = gmail.users().messages().list(
            userId="me",
            q=LINKEDIN_QUERY,
            maxResults=min(max(int(limit), 1), 25),
        ).execute()
        listed = response.get("messages", [])

        with self._lock:
            if not self._baseline_initialized:
                self._seen_ids.update(item["id"] for item in listed)
                self._baseline_initialized = True
                self._save_seen_ids()
                return {"status": "connected", "messages": []}
            unseen = [item for item in listed if item["id"] not in self._seen_ids]

        notifications = []
        newly_seen = set()
        for item in unseen:
            raw = gmail.users().messages().get(
                userId="me",
                id=item["id"],
                format="full",
            ).execute()
            notifications.append(self._parse_message(raw))
            newly_seen.add(item["id"])

        with self._lock:
            self._seen_ids.update(newly_seen)
            self._save_seen_ids()

        return {"status": "connected", "messages": notifications}
