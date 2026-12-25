"""Launch Personal AI Assistant in a native desktop window.

The Flask app remains the single source of truth for the web and desktop
interfaces. The server listens only on loopback and uses an ephemeral port.
"""
from __future__ import annotations

import threading
import time
from urllib.error import URLError
from urllib.request import urlopen

from werkzeug.serving import make_server

from app import create_app


def wait_for_server(url: str, timeout: float = 10.0) -> None:
    """Wait until Flask responds before asking the webview to navigate."""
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

        time.sleep(0.15)

    raise RuntimeError(
        f"Local Flask server did not become ready at {url}: {last_error}"
    )


def main() -> None:
    try:
        import webview
    except ImportError as exc:
        raise SystemExit(
            "Desktop dependencies are missing. Run: "
            "pip install -r requirements-desktop.txt"
        ) from exc

    app = create_app()
    server = make_server("127.0.0.1", 0, app, threaded=True)
    port = server.server_port
    base_url = f"http://127.0.0.1:{port}"

    server_thread = threading.Thread(
        target=server.serve_forever,
        name="personal-ai-flask",
        daemon=True,
    )
    server_thread.start()

    try:
        # Do not open the native browser until Flask is actually responding.
        wait_for_server(f"{base_url}/api/health")
        print(f"Personal AI Assistant server ready: {base_url}", flush=True)
        print("If the window is still blank, inspect the WebView devtools.", flush=True)

        webview.create_window(
            title="Personal AI Assistant",
            url=base_url,
            width=1440,
            height=900,
            min_size=(900, 600),
            background_color="#0b0a12",
        )

        # Debug mode exposes WebView developer tools for diagnosing load errors.
        webview.start(gui="qt", debug=True)
    finally:
        server.shutdown()
        server.server_close()
        server_thread.join(timeout=3)


if __name__ == "__main__":
    main()
