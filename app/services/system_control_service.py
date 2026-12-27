import re
import shutil
import subprocess


class SystemControlService:
    """Safe, allowlisted controls for the local Ubuntu desktop."""

    @staticmethod
    def _run(command, label):
        if not shutil.which(command[0]):
            raise RuntimeError(f"{command[0]} is not installed.")
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=8,
            check=False,
        )
        if result.returncode != 0:
            detail = (result.stderr or result.stdout or f"{label} failed.").strip()
            raise RuntimeError(detail[:250])
        return (result.stdout or "").strip()

    @classmethod
    def execute(cls, action, percent=None):
        if action in ("bluetooth_on", "bluetooth_off"):
            state = "on" if action.endswith("_on") else "off"
            cls._run(["bluetoothctl", "power", state], "Bluetooth control")
            return f"Bluetooth turned {state}, sir."

        if action in ("wifi_on", "wifi_off"):
            state = "on" if action.endswith("_on") else "off"
            cls._run(["nmcli", "radio", "wifi", state], "Wi-Fi control")
            return f"Wi-Fi turned {state}, sir."

        if action in ("volume_up", "volume_down", "volume_set"):
            if action == "volume_set":
                if isinstance(percent, bool) or not isinstance(percent, int) or not 0 <= percent <= 100:
                    raise ValueError("Volume must be a whole number from 0 to 100.")
                target = percent
            else:
                output = cls._run(
                    ["pactl", "get-sink-volume", "@DEFAULT_SINK@"],
                    "Volume lookup",
                )
                match = re.search(r"/\\s*(\\d+)%", output)
                if not match:
                    raise RuntimeError("Unable to read the current output volume.")
                current = int(match.group(1))
                target = min(100, current + 5) if action == "volume_up" else max(0, current - 5)

            cls._run(
                ["pactl", "set-sink-volume", "@DEFAULT_SINK@", f"{target}%"],
                "Volume control",
            )
            return f"Volume set to {target} percent, sir."

        if action in ("volume_mute", "volume_unmute"):
            state = "1" if action == "volume_mute" else "0"
            cls._run(
                ["pactl", "set-sink-mute", "@DEFAULT_SINK@", state],
                "Mute control",
            )
            return "Audio muted, sir." if state == "1" else "Audio unmuted, sir."

        raise ValueError("Unsupported system control action.")
