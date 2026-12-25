#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PYTHON_BIN="${PROJECT_DIR}/venv/bin/python"

if [[ ! -x "${PYTHON_BIN}" ]]; then
    echo "Virtual environment not found at ${PROJECT_DIR}/venv"
    echo "Create it first with: python3 -m venv venv"
    exit 1
fi

if ! command -v google-chrome >/dev/null 2>&1 \
   && ! command -v google-chrome-stable >/dev/null 2>&1 \
   && ! command -v chromium >/dev/null 2>&1 \
   && ! command -v chromium-browser >/dev/null 2>&1; then
    echo "Google Chrome or Chromium is required for the desktop window."
    echo "Install Chrome/Chromium, then run this installer again."
    exit 1
fi

APP_DIR="${HOME}/.local/share/applications"
DESKTOP_FILE="${APP_DIR}/personal-ai-assistant.desktop"
mkdir -p "${APP_DIR}"

cat > "${DESKTOP_FILE}" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=Personal AI Assistant
Comment=Your private AI workspace
Exec="${PYTHON_BIN}" "${PROJECT_DIR}/desktop.py"
Path=${PROJECT_DIR}
Terminal=false
Categories=Utility;Development;
StartupNotify=true
EOF

chmod 644 "${DESKTOP_FILE}"

echo
echo "Desktop launcher installed:"
echo "${DESKTOP_FILE}"
echo "Find 'Personal AI Assistant' in the Ubuntu applications menu."
