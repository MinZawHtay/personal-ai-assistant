"""Launch Personal AI Assistant in a dedicated desktop-style Chrome window.

Using the installed Chrome/Chromium engine keeps the desktop experience aligned
with the normal website, including the existing YouTube search list and player.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import threading
import time
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

from werkzeug.serving import make_server

from app import create_app


BROWSER_CANDIDATES = (
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
)


def find_browser() -> str:
    """Find Chrome/Chromium, or honor an explicit browser executable."""
    configured = os.environ.get("PERSONAL_AI_BROWSER")
    if configured:
        browser = shutil.which(configured) or (
            configured if Path(configured).is_file() else None
        )
        if browser:
            return str(browser)
        raise RuntimeError(
            f"PERSONAL_AI_BROWSER was set but not found: {configured}"
        )

    for candidate in BROWSER_CANDIDATES:
        browser = shutil.which(candidate)
        if browser:
            return browser

    raise RuntimeError(
        "Google Chrome or Chromium was not found. Install Chrome/Chromium, "
        "or set PERSONAL_AI_BROWSER to its executable path."
    )


def wait_for_server(url: str, timeout: float = 15.0) -> None:
    """Wait until Flask is responding before launching the desktop window."""
    deadline = time.monotonic() + timeout
    last_error: Exception | None = None

    while time.monotonic() < deadline:
        try:
            with urlopen(url, timeout=1.0) as response:
                if response.status == 200:
                    return
                last_error = RuntimeError(
                    f"Health check returned HTTP {response.status}"
                )
        except (URLError, TimeoutError, OSError) as error:
            last_error = error
        time.sleep(0.2)

    raise RuntimeError(
        f"Local Flask server did not become ready at {url}: {last_error}"
    )


def main() -> None:
    browser = find_browser()
    app = create_app()

    # Bind only to localhost and let the OS choose an available port.
    server = make_server("127.0.0.1", 0, app, threaded=True)
    url = f"http://127.0.0.1:{server.server_port}"

    server_thread = threading.Thread(
        target=server.serve_forever,
        name="personal-ai-flask",
        daemon=True,
    )
    server_thread.start()

    profile_dir = tempfile.mkdtemp(prefix="personal-ai-desktop-")
    os.environ["PERSONAL_AI_CHROME_PROFILE"] = profile_dir
    browser_process = None

    try:
        wait_for_server(f"{url}/api/health")
        print(f"Personal AI Assistant is ready at {url}", flush=True)
        print(f"Launching desktop window with: {browser}", flush=True)

        command = [
            browser,
            f"--app={url}",
            f"--user-data-dir={profile_dir}",
            "--remote-debugging-port=9222",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-session-crashed-bubble",
        ]

        browser_process = subprocess.Popen(command)
        return_code = browser_process.wait()
        if return_code:
            raise RuntimeError(
                f"Desktop browser exited with status {return_code}."
            )
    finally:
        if browser_process and browser_process.poll() is None:
            browser_process.terminate()
            try:
                browser_process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                browser_process.kill()

        server.shutdown()
        server.server_close()
        server_thread.join(timeout=3)
        shutil.rmtree(profile_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
