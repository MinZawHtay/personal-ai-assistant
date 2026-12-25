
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
            "play", "resume", "play music", "play again",
            "play video", "play youtube", "resume video",
            "pause", "pause music", "pause video", "pause youtube", "stop",
            "next", "next song", "next track", "next video",
            "next youtube video",
            "close tab", "close current tab", "close youtube tab",
            "close video tab", "close youtube",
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
        """Send a keyboard shortcut to a visible Chrome/Chromium window."""
        browsers = ["Google Chrome", "Chromium"]
        windows = []

        for browser in browsers:
            result = self._run([
                "xdotool", "search", "--onlyvisible", "--name", browser
            ])
            if result and result.returncode == 0:
                windows.extend(
                    line.strip()
                    for line in result.stdout.splitlines()
                    if line.strip()
                )

        windows = list(dict.fromkeys(windows))
        if not windows:
            return "Google Chrome or Chromium window was not found."

        # Prefer the currently focused browser window when possible.
        active = self._run(["xdotool", "getactivewindow"])
        window_id = (
            active.stdout.strip()
            if active and active.returncode == 0
            and active.stdout.strip() in windows
            else windows[0]
        )

        activate = self._run([
            "xdotool", "windowactivate", "--sync", window_id
        ])
        if activate is None or activate.returncode != 0:
            return "Unable to activate browser window."

        shortcut = self._run([
            "xdotool", "key", "--clearmodifiers", key
        ])
        if shortcut is None or shortcut.returncode != 0:
            return "Unable to send keyboard shortcut."

        return None

    def _youtube_playback_action(self, action):
        """
        Control Chrome's YouTube media session through playerctl when
        available; otherwise use YouTube's keyboard shortcut.
        """
        result = self._run(["playerctl", "-l"])
        players = []
        if result and result.returncode == 0:
            players = [
                item.strip()
                for item in result.stdout.splitlines()
                if item.strip()
                and any(name in item.lower() for name in ("chrome", "chromium"))
            ]

        for player in players:
            control = self._run(["playerctl", "-p", player, action])
            if control and control.returncode == 0:
                return None

        # YouTube's K key toggles play/pause in the active video player.
        return self._youtube_browser_shortcut("k")


    def execute(self, message):

        text = message.lower().strip()

        commands = {
            "play": "play",
            "resume": "play",
            "play music": "play",
            "play again": "play",
            "play video": "play",
            "play youtube": "play",
            "resume video": "play",

            "pause": "pause",
            "pause music": "pause",
            "pause video": "pause",
            "pause youtube": "pause",
            "stop": "pause",

            "next": "next",
            "next song": "next",
            "next track": "next",
            "next video": "next",
            "next youtube video": "next",

            "close tab": "close_tab",
            "close current tab": "close_tab",
            "close youtube tab": "close_tab",
            "close video tab": "close_tab",
            "close youtube": "close_tab",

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
        # YOUTUBE TAB CONTROL
        # ======================================

        if action == "close_tab":
            error = self._youtube_browser_shortcut("ctrl+w")
            if error:
                return error
            return "Closed the current Chrome tab."

        if action in ("play", "pause"):
            error = self._youtube_playback_action(action)
            if error:
                return error
            return (
                "YouTube playback resumed."
                if action == "play"
                else "YouTube video paused."
            )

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
