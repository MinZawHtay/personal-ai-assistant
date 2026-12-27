import os

from app import create_app

app = create_app()

if __name__ == "__main__":
    # Keep loopback as the safe default. Set JARVIS_HOST=0.0.0.0
    # only when intentionally enabling access from your trusted LAN.
    app.run(
        host=os.getenv("JARVIS_HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "8000")),
        debug=False
    )
