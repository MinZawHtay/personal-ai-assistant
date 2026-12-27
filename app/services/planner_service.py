import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from flask import current_app


TZ = ZoneInfo("Asia/Yangon")


class PlannerService:
    @staticmethod
    @contextmanager
    def _db():
        path = Path(current_app.root_path).parent / "instance" / "jarvis_planner.sqlite3"
        path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(path)
        conn.row_factory = sqlite3.Row
        conn.execute("""
            CREATE TABLE IF NOT EXISTS planner_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                kind TEXT NOT NULL CHECK(kind IN ('task','alarm','reminder')),
                title TEXT NOT NULL,
                due_at TEXT,
                repeat_rule TEXT NOT NULL DEFAULT 'none',
                priority TEXT NOT NULL DEFAULT 'normal',
                status TEXT NOT NULL DEFAULT 'active',
                created_at TEXT NOT NULL
            )
        """)
        conn.commit()
        try:
            yield conn
            conn.commit()
        finally:
            conn.close()

    @classmethod
    def list_items(cls):
        with cls._db() as conn:
            rows = conn.execute(
                "SELECT * FROM planner_items WHERE status != 'deleted' ORDER BY "
                "CASE kind WHEN 'alarm' THEN 0 WHEN 'reminder' THEN 1 ELSE 2 END, due_at"
            ).fetchall()
            return [dict(row) for row in rows]

    @classmethod
    def create_item(cls, data):
        kind = data.get("kind")
        title = str(data.get("title") or "").strip()
        due_at = data.get("due_at")
        repeat = data.get("repeat_rule", "none")
        priority = data.get("priority", "normal")
        if kind not in ("task", "alarm", "reminder") or not title or len(title) > 180:
            raise ValueError("Choose a valid item type and enter a title (max 180 characters).")
        if kind in ("alarm", "reminder"):
            if not isinstance(due_at, str) or not due_at:
                raise ValueError("A date and time are required.")
            try:
                datetime.fromisoformat(due_at)
            except ValueError:
                raise ValueError("Invalid date and time.")
        else:
            due_at = due_at or None
        if repeat not in ("none", "daily"):
            raise ValueError("Repeat must be none or daily.")
        if kind == "task" and priority not in ("low", "normal", "high"):
            raise ValueError("Invalid task priority.")
        with cls._db() as conn:
            cur = conn.execute(
                "INSERT INTO planner_items(kind,title,due_at,repeat_rule,priority,status,created_at) "
                "VALUES(?,?,?,?,?,'active',?)",
                (kind, title, due_at, repeat, priority, datetime.now(TZ).isoformat())
            )
            row = conn.execute("SELECT * FROM planner_items WHERE id=?", (cur.lastrowid,)).fetchone()
            return dict(row)

    @classmethod
    def update_item(cls, item_id, data):
        allowed = {"title", "due_at", "repeat_rule", "priority", "status"}
        updates = {key: value for key, value in data.items() if key in allowed}
        if not updates:
            raise ValueError("No valid changes provided.")
        if "status" in updates and updates["status"] not in ("active", "done", "dismissed"):
            raise ValueError("Invalid status.")
        if "repeat_rule" in updates and updates["repeat_rule"] not in ("none", "daily"):
            raise ValueError("Invalid repeat rule.")
        if "title" in updates:
            updates["title"] = str(updates["title"]).strip()
            if not updates["title"] or len(updates["title"]) > 180:
                raise ValueError("Title must be 1–180 characters.")
        with cls._db() as conn:
            row = conn.execute("SELECT * FROM planner_items WHERE id=? AND status!='deleted'", (item_id,)).fetchone()
            if not row:
                return None
            if row["kind"] == "task" and updates.get("status") == "done":
                pass
            if row["kind"] in ("alarm", "reminder") and updates.get("due_at"):
                datetime.fromisoformat(updates["due_at"])
            assignments = ",".join(f"{key}=?" for key in updates)
            conn.execute(f"UPDATE planner_items SET {assignments} WHERE id=?", (*updates.values(), item_id))
            return dict(conn.execute("SELECT * FROM planner_items WHERE id=?", (item_id,)).fetchone())

    @classmethod
    def delete_item(cls, item_id):
        with cls._db() as conn:
            cur = conn.execute("UPDATE planner_items SET status='deleted' WHERE id=?", (item_id,))
            return cur.rowcount > 0

    @classmethod
    def due_events(cls):
        now = datetime.now(TZ)
        events = []
        with cls._db() as conn:
            rows = conn.execute(
                "SELECT * FROM planner_items WHERE status='active' AND kind IN ('alarm','reminder') AND due_at IS NOT NULL"
            ).fetchall()
            for row in rows:
                try:
                    due = datetime.fromisoformat(row["due_at"])
                    if due.tzinfo is None:
                        due = due.replace(tzinfo=TZ)
                except ValueError:
                    continue
                if due <= now:
                    events.append(dict(row))
                    if row["repeat_rule"] == "daily":
                        next_due = due + timedelta(days=1)
                        while next_due <= now:
                            next_due += timedelta(days=1)
                        conn.execute("UPDATE planner_items SET due_at=? WHERE id=?", (next_due.isoformat(), row["id"]))
                    else:
                        conn.execute("UPDATE planner_items SET status='dismissed' WHERE id=?", (row["id"],))
            conn.commit()
        return events
