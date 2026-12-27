import hmac
import subprocess


from flask import Blueprint, jsonify, request

from app.config import Config
from app.services.desktop_service import DesktopService
from app.services.system_control_service import SystemControlService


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
    # Handle explicit, allowlisted laptop commands locally without spending Groq quota.
    normalized = message.lower().strip()
    system_phrases = {
        "turn wifi on": "wifi_on", "wifi on": "wifi_on", "enable wifi": "wifi_on",
        "turn wifi off": "wifi_off", "wifi off": "wifi_off", "disable wifi": "wifi_off",
        "turn bluetooth on": "bluetooth_on", "bluetooth on": "bluetooth_on", "enable bluetooth": "bluetooth_on",
        "turn bluetooth off": "bluetooth_off", "bluetooth off": "bluetooth_off", "disable bluetooth": "bluetooth_off",
        "volume up": "volume_up", "increase volume": "volume_up",
        "volume down": "volume_down", "decrease volume": "volume_down",
        "mute": "volume_mute", "unmute": "volume_unmute",
        "lock laptop": "lock", "lock my laptop": "lock",
    }
    if normalized in system_phrases:
        try:
            answer = SystemControlService.execute(system_phrases[normalized])
            return jsonify({"type": "control", "response": answer})
        except (ValueError, RuntimeError, subprocess.TimeoutExpired) as error:
            return jsonify({"error": str(error)}), 502

    if DesktopService.is_media_control_request(message):
        try:
            answer = DesktopService().execute(message)
            return jsonify({"type": "control", "response": answer})
        except Exception:
            return jsonify({"error": "Unable to execute the requested desktop action."}), 502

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


@mobile_bp.route("/control", methods=["POST"])
def control():
    """Authenticated mobile control; only explicit allowlisted actions are accepted."""
    if not request.is_json:
        return jsonify({"error": "JSON required."}), 400
    data = request.get_json(silent=True) or {}
    action = data.get("action")
    percent = data.get("percent")
    confirm = data.get("confirm") is True

    if action in {
        "bluetooth_on", "bluetooth_off", "wifi_on", "wifi_off",
        "volume_up", "volume_down", "volume_set", "volume_mute", "volume_unmute",
    }:
        try:
            return jsonify({"status": "ok", "response": SystemControlService.execute(action, percent)})
        except ValueError as error:
            return jsonify({"error": str(error)}), 400
        except RuntimeError as error:
            return jsonify({"error": str(error)}), 502
        except subprocess.TimeoutExpired:
            return jsonify({"error": "The system command timed out."}), 504

    if action in {"media_play", "media_pause", "media_next", "media_previous", "media_stop"}:
        commands = {
            "media_play": "play", "media_pause": "pause", "media_next": "next",
            "media_previous": "previous", "media_stop": "stop",
        }
        try:
            return jsonify({"status": "ok", "response": DesktopService().execute(commands[action])})
        except Exception:
            return jsonify({"error": "Unable to control media playback."}), 502

    if action in {"lock", "shutdown", "restart"}:
        if action in {"shutdown", "restart"} and not confirm:
            return jsonify({"confirmation_required": True, "action": action}), 409
        commands = {
            "lock": ["loginctl", "lock-session"],
            "shutdown": ["systemctl", "poweroff"],
            "restart": ["systemctl", "reboot"],
        }
        try:
            result = subprocess.run(commands[action], capture_output=True, text=True, timeout=8, check=False)
            if result.returncode != 0:
                detail = (result.stderr or result.stdout or "Command failed.").strip()
                return jsonify({"error": detail[:250]}), 502
            return jsonify({"status": "accepted", "response": f"{action.title()} command accepted."})
        except subprocess.TimeoutExpired:
            return jsonify({"status": "accepted", "response": f"{action.title()} command accepted."})

    return jsonify({"error": "Unsupported control action."}), 400
