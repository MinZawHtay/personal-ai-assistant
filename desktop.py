"""Launch Personal AI Assistant in a native desktop window.

The Flask app remains the single source of truth for the web and desktop
interfaces. This launcher serves it on a loopback-only ephemeral port.
"""
from __future__ import annotations

import threading
from werkzeug.serving import make_server

from app import create_app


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

    server_thread = threading.Thread(
        target=server.serve_forever,
        name="personal-ai-flask",
        daemon=True,
    )
    server_thread.start()

    try:
        webview.create_window(
            title="Personal AI Assistant",
            url=f"http://127.0.0.1:{port}",
            width=1440,
            height=900,
            min_size=(900, 600),
            background_color="#0b0a12",
        )
        # Use Qt on Linux to provide a consistent native desktop window.
        webview.start(gui="qt", debug=False)
    finally:
        server.shutdown()
        server.server_close()
        server_thread.join(timeout=3)


if __name__ == "__main__":
    main()
