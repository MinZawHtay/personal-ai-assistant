
import shutil
import subprocess


class DesktopService:

    @staticmethod
    def open_in_chrome(url):
        """Open a YouTube URL in a new Google Chrome tab."""
        if not url or not url.startswith("https://www.youtube.com/watch?"):
            return "Invalid YouTube video URL."

        chrome = (
            shutil.which("google-chrome")
            or shutil.which("google-chrome-stable")
        )

        if not chrome:
            return "Google Chrome was not found."

        try:
            subprocess.Popen(
                [chrome, "--new-tab", url],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
            )
            return None
        except OSError:
            return "Unable to open the video in Google Chrome."

    @staticmethod
    def _run(command, timeout=5):
        try:
            return subprocess.run(
                command,
                capture_output=True,
                text=True,
                timeout=timeout,
                check=False
            )
        except (subprocess.TimeoutExpired, OSError):
            return None

    @staticmethod
    def is_media_control_request(message):
        commands = {
            "play", "resume", "play music",
            "pause", "pause music", "stop",
            "next", "next song", "next track",
            "previous", "previous song", "previous track",
            "prev",
            "volume up", "increase volume",
            "volume down", "decrease volume",
            "mute", "unmute",
            "what is playing", "current song", "now playing"
        }

        return message.lower().strip() in commands

    def _get_player(self):
        result = self._run(["playerctl", "-l"])

        if result is None or result.returncode != 0:
            return None

        players = [
            p.strip()
            for p in result.stdout.splitlines()
            if p.strip()
        ]

        if not players:
            return None

        # Prefer currently playing player.
        for player in players:
            status = self._run([
                "playerctl", "-p", player, "status"
            ])

            if (
                status
                and status.returncode == 0
                and status.stdout.strip() == "Playing"
            ):
                return player

        # Use first available player if paused.
        return players[0]

    
    def _youtube_browser_shortcut(self, key):
        """
        Control the visible Google Chrome / Chromium window.
        """

        browsers = [
            "Google Chrome",
            "Chromium"
        ]

        windows = []

        for browser in browsers:
            result = self._run([
                "xdotool",
                "search",
                "--onlyvisible",
                "--name",
                browser
            ])

            if result and result.returncode == 0:
                windows.extend(
                    line.strip()
                    for line in result.stdout.splitlines()
                    if line.strip()
                )

        # Remove duplicate window IDs.
        windows = list(dict.fromkeys(windows))

        if not windows:
            return "Google Chrome or Chromium window was not found."

        window_id = windows[0]

        activate = self._run([
            "xdotool",
            "windowactivate",
            "--sync",
            window_id
        ])

        if activate is None or activate.returncode != 0:
            return "Unable to activate browser window."

        shortcut = self._run([
            "xdotool",
            "key",
            "--clearmodifiers",
            key
        ])

        if shortcut is None or shortcut.returncode != 0:
            return "Unable to send keyboard shortcut."

        return None


    def execute(self, message):

        text = message.lower().strip()

        commands = {
            "play": "play",
            "resume": "play",
            "play music": "play",

            "pause": "pause",
            "pause music": "pause",
            "stop": "pause",

            "next": "next",
            "next song": "next",
            "next track": "next",

            "previous": "previous",
            "previous song": "previous",
            "previous track": "previous",
            "prev": "previous",

            "volume up": "volume_up",
            "increase volume": "volume_up",

            "volume down": "volume_down",
            "decrease volume": "volume_down",

            "mute": "mute",
            "unmute": "unmute",

            "what is playing": "status",
            "current song": "status",
            "now playing": "status",
        }

        action = commands.get(text)

        if not action:
            return "Unknown media command."

        # ======================================
        # YOUTUBE NEXT / PREVIOUS
        # ======================================

        if action == "next":
            error = self._youtube_browser_shortcut("shift+n")

            if error:
                return error

            return "YouTube next-video shortcut sent."

        if action == "previous":
            error = self._youtube_browser_shortcut("shift+p")

            if error:
                return error

            return "YouTube previous-video shortcut sent."

        # ======================================
        # SYSTEM VOLUME
        # ======================================

        if action in ("volume_up", "volume_down"):

            value = "+5%" if action == "volume_up" else "-5%"

            result = self._run([
                "pactl",
                "set-sink-volume",
                "@DEFAULT_SINK@",
                value
            ])

            if result is None or result.returncode != 0:
                return "Unable to change system volume."

            return (
                "Volume increased by 5%."
                if action == "volume_up"
                else "Volume decreased by 5%."
            )

        # ======================================
        # MUTE / UNMUTE
        # ======================================

        if action in ("mute", "unmute"):

            value = "1" if action == "mute" else "0"

            result = self._run([
                "pactl",
                "set-sink-mute",
                "@DEFAULT_SINK@",
                value
            ])

            if result is None or result.returncode != 0:
                return "Unable to change audio mute."

            return (
                "Audio muted."
                if action == "mute"
                else "Audio unmuted."
            )

        # ======================================
        # PLAYER CONTROL
        # ======================================

        player = self._get_player()

        if not player:
            return "No compatible media player found."

        if action == "status":

            result = self._run([
                "playerctl",
                "-p", player,
                "metadata",
                "--format",
                "{{artist}} - {{title}}"
            ])

            if result is None or result.returncode != 0:
                return "Unable to read current song."

            return f"Currently playing: {result.stdout.strip()}"

        result = self._run([
            "playerctl",
            "-p", player,
            action
        ])

        if result is None or result.returncode != 0:
            error = (
                result.stderr.strip()
                if result else "Command timed out."
            )

            return f"Could not {action} music: {error}"

        return f"Music {action} successful ({player})."
