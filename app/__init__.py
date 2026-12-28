import hmac

from flask import Flask, Response, abort, request

from app.config import Config
from app.routes.chat import chat_bp, init_chat
from app.routes.mobile import mobile_bp, init_mobile
from app.routes.telegram import telegram_bp, init_telegram
from app.routes.linkedin import linkedin_bp, init_linkedin
from app.routes.planner import planner_bp
from app.services.conversation import ConversationService
from app.services.telegram_service import TelegramInboxService
from app.services.gmail_service import GmailNotificationService


def create_app():
    Config.validate()
    app = Flask(__name__)
    app.config.update(
        SECRET_KEY=Config.SECRET_KEY,
        YOUTUBE_API_KEY=Config.YOUTUBE_API_KEY,
        GOOGLE_OAUTH_REDIRECT_URI=Config.GOOGLE_OAUTH_REDIRECT_URI,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=False,
        MAX_CONTENT_LENGTH=64 * 1024,
    )

    service = ConversationService()
    init_chat(service)
    init_mobile(service)

    telegram_service = TelegramInboxService()
    init_telegram(telegram_service, service)
    telegram_service.start()

    gmail_service = GmailNotificationService()
    init_linkedin(gmail_service, service)

    app.register_blueprint(chat_bp)
    app.register_blueprint(mobile_bp)
    app.register_blueprint(telegram_bp)
    app.register_blueprint(linkedin_bp)
    app.register_blueprint(planner_bp)

    @app.before_request
    def restrict_lan_access():
        # Mobile API keeps its independent Bearer-token authentication.
        remote = request.remote_addr or ""
        if remote in {"127.0.0.1", "::1"} or request.path.startswith("/api/mobile/"):
            return

        # Full web UI and its APIs require HTTP Basic Auth on the trusted LAN.
        username = Config.WEB_UI_USERNAME or ""
        password = Config.WEB_UI_PASSWORD or ""
        if not password:
            abort(403, description="LAN web access is not configured.")

        auth = request.authorization
        supplied_username = (auth.username or "") if auth and auth.type.lower() == "basic" else ""
        supplied_password = (auth.password or "") if auth and auth.type.lower() == "basic" else ""
        valid = (
            hmac.compare_digest(supplied_username, username)
            and hmac.compare_digest(supplied_password, password)
        )
        if not valid:
            return Response(
                "JARVIS LAN access requires authentication.",
                401,
                {"WWW-Authenticate": 'Basic realm="JARVIS", charset="UTF-8"'},
                mimetype="text/plain",
            )

        # Reject cross-origin state-changing browser requests to reduce CSRF risk.
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            origin = (request.headers.get("Origin") or "").rstrip("/")
            expected_origin = request.host_url.rstrip("/")
            if not origin or origin != expected_origin:
                abort(403, description="Cross-origin requests are not allowed.")

        request.environ["jarvis_lan_authenticated"] = True

    @app.route("/")
    def index():
        from flask import render_template
        return render_template("index.html")

    return app
