from flask import Flask

from app.config import Config
from app.routes.chat import chat_bp, init_chat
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

        # YouTube API
        YOUTUBE_API_KEY=Config.YOUTUBE_API_KEY,

        # Google OAuth callback
        GOOGLE_OAUTH_REDIRECT_URI=Config.GOOGLE_OAUTH_REDIRECT_URI,

        # Session security
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=False,

        # Request size limit
        MAX_CONTENT_LENGTH=64 * 1024
    )

    service = ConversationService()
    init_chat(service)

    telegram_service = TelegramInboxService()
    init_telegram(telegram_service, service)
    telegram_service.start()

    gmail_service = GmailNotificationService()
    init_linkedin(gmail_service, service)

    app.register_blueprint(chat_bp)
    app.register_blueprint(telegram_bp)
    app.register_blueprint(linkedin_bp)
    app.register_blueprint(planner_bp)

    @app.route("/")
    def index():
        from flask import render_template
        return render_template("index.html")

    return app
