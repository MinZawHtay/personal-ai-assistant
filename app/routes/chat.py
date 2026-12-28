
import shutil
import subprocess

import requests

from flask import Blueprint, jsonify, request, session, Response

from app.config import Config

from app.services.youtube_service import YouTubeService
from app.services.desktop_service import DesktopService
from app.services.voice_service import VoiceService
from app.services.weather_service import WeatherService
from app.services.system_control_service import SystemControlService


chat_bp = Blueprint("chat", __name__)

conversation_service = None


def _local_or_authenticated():
    return (
        request.remote_addr in ("127.0.0.1", "::1")
        or request.environ.get("jarvis_lan_authenticated") is True
    )


def init_chat(service):
    global conversation_service
    conversation_service = service


@chat_bp.route("/api/chat", methods=["POST"])
def chat():

    # ==========================================
    # 1. VALIDATE REQUEST
    # ==========================================

    if not request.is_json:
        return jsonify({
            "error": "JSON required"
        }), 400

    data = request.get_json(silent=True) or {}

    message = data.get("message")

    if not isinstance(message, str):
        return jsonify({
            "error": "Invalid message"
        }), 400

    message = message.strip()

    if not message:
        return jsonify({
            "error": "Message is required"
        }), 400

    if len(message) > 10000:
        return jsonify({
            "error": "Message is too long"
        }), 400

    if conversation_service is None:
        return jsonify({
            "error": "Chat service is not initialized."
        }), 503

    if "chat_id" not in session:
        session["chat_id"] = (
            conversation_service.create_session()
        )

    # ==========================================
    # 2. LIVE SYSTEM MONITORING + DESKTOP CONTROL
    # ==========================================

    try:

        desktop = DesktopService()
        if DesktopService.is_system_monitor_request(message):
            return jsonify({
                "type": "chat",
                "response": desktop.get_system_report(),
            })

        if DesktopService.is_media_control_request(message):

            answer = desktop.execute(message)

            return jsonify({
                "type": "chat",
                "response": answer,
            })

        # ==========================================
        # 3. YOUTUBE VIDEO SEARCH
        # ==========================================

        if YouTubeService.is_youtube_request(message):

            youtube = YouTubeService()

            query = YouTubeService.extract_search_query(
                message
            )

            videos = youtube.search_videos(
                query=query,
                max_results=5
            )

            if not videos:
                return jsonify({
                    "type": "youtube",
                    "response": (
                        f"No YouTube videos found for: {query}"
                    ),
                    "query": query,
                    "videos": [],
                })

            # "Play ..." opens the first matching video directly in Chrome.
            # "Search YouTube for ..." continues to show the results list.
            play_text = message.lower().strip()
            is_play_request = (
                play_text.startswith("play ")
                or play_text.startswith("please play ")
                or play_text.startswith("watch ")
                or play_text.startswith("please watch ")
            )

            if is_play_request:
                video_url = videos[0].get("youtube_url")
                error = DesktopService.open_in_chrome(video_url)

                if error:
                    return jsonify({
                        "type": "chat",
                        "response": error,
                    }), 500

                return jsonify({
                    "type": "chat",
                    "response": f"Playing on YouTube in Chrome: {videos[0].get('title', query)}",
                })

            return jsonify({
                "type": "youtube",
                "response": (
                    f"Found {len(videos)} YouTube videos "
                    f"for: {query}"
                ),
                "query": query,
                "videos": videos,
            })

        # ==========================================
        # 4. NORMAL GROQ AI CHAT
        # ==========================================

        answer = conversation_service.send_message(
            session["chat_id"],
            message
        )

        return jsonify({
            "type": "chat",
            "response": answer,
        })

    # ==========================================
    # 5. ERROR HANDLING
    # ==========================================

    except RuntimeError as error:

        return jsonify({
            "error": str(error)
        }), 502

    except Exception:

        return jsonify({
            "error": "Unable to process your request."
        }), 500


@chat_bp.route("/api/system/control", methods=["POST"])
def system_control():
    """Execute only approved local Bluetooth, Wi-Fi, and audio controls."""
    if not _local_or_authenticated():
        return jsonify({"error": "Local access only."}), 403
    if not request.is_json:
        return jsonify({"error": "JSON required."}), 400

    data = request.get_json(silent=True) or {}
    action = data.get("action")
    percent = data.get("percent")
    try:
        response = SystemControlService.execute(action, percent)
        return jsonify({"status": "ok", "response": response})
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    except RuntimeError as error:
        return jsonify({"error": str(error)}), 502
    except subprocess.TimeoutExpired:
        return jsonify({"error": "The system command timed out."}), 504
    except Exception:
        return jsonify({"error": "Unable to execute the system control."}), 500


@chat_bp.route("/api/weather", methods=["GET"])
def current_weather():
    """Return current Yangon weather and today's rain outlook."""
    if not _local_or_authenticated():
        return jsonify({"error": "Local access only."}), 403

    try:
        weather = WeatherService.get_current_weather()
        return jsonify(weather)
    except requests.RequestException:
        return jsonify({"error": "Unable to reach the live weather service. Please try again shortly."}), 502
    except RuntimeError as error:
        return jsonify({"error": str(error)}), 502
    except Exception:
        return jsonify({"error": "Unable to retrieve current weather."}), 502


@chat_bp.route("/api/system/power", methods=["POST"])
def system_power():
    """Run one of the explicitly allowlisted local desktop power actions."""
    if not _local_or_authenticated():
        return jsonify({"error": "Local access only."}), 403

    if not request.is_json:
        return jsonify({"error": "JSON required."}), 400

    action = (request.get_json(silent=True) or {}).get("action")
    commands = {
        "lock": ["loginctl", "lock-session"],
        "shutdown": ["systemctl", "poweroff"],
    }
    command = commands.get(action)
    if not command:
        return jsonify({"error": "Unsupported system action."}), 400

    if not shutil.which(command[0]):
        return jsonify({"error": f"{command[0]} is not installed."}), 503

    try:
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=8,
            check=False,
        )
        if result.returncode != 0:
            detail = (result.stderr or result.stdout or "Command failed.").strip()
            return jsonify({"error": detail[:300]}), 500
        return jsonify({"status": "ok", "action": action})
    except subprocess.TimeoutExpired:
        # A successful shutdown may terminate the process before it can reply.
        if action == "shutdown":
            return jsonify({"status": "accepted", "action": action})
        return jsonify({"error": "The desktop lock command timed out."}), 504
    except Exception:
        return jsonify({"error": "Unable to execute the system command."}), 500


@chat_bp.route("/api/voice", methods=["POST"])
def generate_voice():
    """Return a short British neural voice response as MP3 audio."""
    if not request.is_json:
        return jsonify({"error": "JSON required"}), 400

    data = request.get_json(silent=True) or {}
    text = data.get("text")
    if not isinstance(text, str) or not text.strip():
        return jsonify({"error": "Speech text is required."}), 400
    if len(text) > 5000:
        return jsonify({"error": "Speech text is too long."}), 400

    try:
        audio = VoiceService.generate(text)
        if not audio:
            return jsonify({"error": "The voice service returned no audio."}), 502
        return Response(
            audio,
            mimetype="audio/mpeg",
            headers={"Cache-Control": "no-store"},
        )
    except Exception:
        return jsonify({"error": "Unable to generate voice audio. Check the internet connection and edge-tts installation."}), 502


@chat_bp.route("/api/chat/new", methods=["POST"])
def new_chat():
    """Discard the current conversation and create a fresh one."""
    if conversation_service is None:
        return jsonify({"error": "Chat service is not initialized."}), 503

    old_chat_id = session.get("chat_id")
    if old_chat_id:
        conversation_service.delete_session(old_chat_id)

    session["chat_id"] = conversation_service.create_session()
    return jsonify({"status": "ok"})


# ==========================================
# 6. HEALTH CHECK
# ==========================================

@chat_bp.route("/api/health", methods=["GET"])
def health():

    return jsonify({
        "status": "online",
        "services": {
            "groq": conversation_service is not None,
            "youtube": bool(Config.YOUTUBE_API_KEY),
            "desktop_agent": all(
                shutil.which(command)
                for command in ("playerctl", "pactl", "xdotool")
            ),
        }
    })
