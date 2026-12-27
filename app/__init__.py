from flask import Flask, abort, request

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
        # When Flask is bound to the LAN for the Android client, keep every
        # existing desktop/integration endpoint loopback-only.
        remote = request.remote_addr or ""
        if remote not in {"127.0.0.1", "::1"} and not request.path.startswith("/api/mobile/"):
            abort(403)

    @app.route("/")
    def index():
        from flask import render_template
        return render_template("index.html")

    return app
