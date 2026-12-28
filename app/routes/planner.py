from flask import Blueprint, jsonify, request

from app.services.planner_service import PlannerService


planner_bp = Blueprint("planner", __name__, url_prefix="/api/planner")


def _local_only():
    return (
        request.remote_addr in ("127.0.0.1", "::1")
        or request.environ.get("jarvis_lan_authenticated") is True
    )


@planner_bp.before_request
def require_local_access():
    if not _local_only():
        return jsonify({"error": "Local access only."}), 403


@planner_bp.route("/items", methods=["GET"])
def list_items():
    return jsonify({"items": PlannerService.list_items()})


@planner_bp.route("/items", methods=["POST"])
def create_item():
    if not request.is_json:
        return jsonify({"error": "JSON required."}), 400
    try:
        item = PlannerService.create_item(request.get_json(silent=True) or {})
        return jsonify({"item": item}), 201
    except ValueError as error:
        return jsonify({"error": str(error)}), 400


@planner_bp.route("/items/<int:item_id>", methods=["PATCH"])
def update_item(item_id):
    if not request.is_json:
        return jsonify({"error": "JSON required."}), 400
    try:
        item = PlannerService.update_item(item_id, request.get_json(silent=True) or {})
        if item is None:
            return jsonify({"error": "Item not found."}), 404
        return jsonify({"item": item})
    except (ValueError, TypeError) as error:
        return jsonify({"error": str(error)}), 400


@planner_bp.route("/items/<int:item_id>", methods=["DELETE"])
def delete_item(item_id):
    if not PlannerService.delete_item(item_id):
        return jsonify({"error": "Item not found."}), 404
    return jsonify({"status": "deleted"})


@planner_bp.route("/due", methods=["GET"])
def due_events():
    return jsonify({"events": PlannerService.due_events()})
