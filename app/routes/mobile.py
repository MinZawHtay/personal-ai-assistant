import hmac

from flask import Blueprint, jsonify, request

from app.config import Config


mobile_bp = Blueprint("mobile", __name__, url_prefix="/api/mobile")
conversation_service = None


def init_mobile(service):
    global conversation_service
    conversation_service = service


def _authorized():
    configured = Config.MOBILE_API_TOKEN
    supplied = request.headers.get("Authorization", "")
    if not configured:
        return False, (jsonify({"error": "Mobile API is not configured on the server."}), 503)
    expected = f"Bearer {configured}"
    if not hmac.compare_digest(supplied, expected):
        return False, (jsonify({"error": "Invalid mobile API credentials."}), 401)
    return True, None


@mobile_bp.before_request
def require_mobile_token():
    allowed, error = _authorized()
    if not allowed:
        return error


@mobile_bp.route("/health", methods=["GET"])
def health():
    return jsonify({
        "status": "online",
        "services": {"groq": conversation_service is not None},
    })


@mobile_bp.route("/chat", methods=["POST"])
def chat():
    if not request.is_json:
        return jsonify({"error": "JSON required."}), 400

    data = request.get_json(silent=True) or {}
    message = data.get("message")
    conversation_id = data.get("conversation_id")

    if not isinstance(message, str) or not message.strip():
        return jsonify({"error": "Message is required."}), 400
    message = message.strip()
    if len(message) > 10000:
        return jsonify({"error": "Message is too long."}), 400
    if conversation_service is None:
        return jsonify({"error": "Chat service is unavailable."}), 503

    if not isinstance(conversation_id, str) or not conversation_id.strip():
        conversation_id = conversation_service.create_session()

    try:
        answer = conversation_service.send_message(conversation_id, message)
        return jsonify({
            "type": "chat",
            "response": answer,
            "conversation_id": conversation_id,
        })
    except RuntimeError as error:
        return jsonify({"error": str(error)}), 502
    except Exception:
        return jsonify({"error": "Unable to process your request."}), 500
