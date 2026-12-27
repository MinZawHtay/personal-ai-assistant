"""Authorize the personal Telegram account locally.

Run from the project root: python scripts/telegram_login.py
The login code and 2FA password are entered in this terminal only.
"""

import os
from pathlib import Path

from dotenv import load_dotenv
from telethon.sync import TelegramClient

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")

api_id = os.getenv("TELEGRAM_API_ID")
api_hash = os.getenv("TELEGRAM_API_HASH")

if not api_id or not api_hash:
    raise SystemExit("Set TELEGRAM_API_ID and TELEGRAM_API_HASH in .env first.")

session_dir = ROOT / "instance"
session_dir.mkdir(parents=True, exist_ok=True)
os.chmod(session_dir, 0o700)

client = TelegramClient(
    str(session_dir / "telegram_user"),
    int(api_id),
    api_hash,
)

try:
    client.start(phone=os.getenv("TELEGRAM_PHONE") or None)
    print("Telegram account authorized. You can now start JARVIS.")
finally:
    client.disconnect()

session_file = session_dir / "telegram_user.session"
if session_file.exists():
    os.chmod(session_file, 0o600)
