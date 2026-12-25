
from flask import Flask

from app.config import Config
from app.routes.chat import chat_bp, init_chat
from app.services.conversation import ConversationService


def create_app():

    Config.validate()

    app = Flask(__name__)

    app.config.update(
        SECRET_KEY=Config.SECRET_KEY,

        # YouTube API
        YOUTUBE_API_KEY=Config.YOUTUBE_API_KEY,

        # Session security
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=False,

        # Request size limit
        MAX_CONTENT_LENGTH=32 * 1024
    )

    service = ConversationService()
    init_chat(service)

    app.register_blueprint(chat_bp)

    @app.route("/")
    def index():
        from flask import render_template
        return render_template("index.html")

    return app
