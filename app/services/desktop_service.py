
import shutil
import subprocess
import time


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

    
    def _activate_youtube_tab(self):
        """
        Locate a Chrome/Chromium window by its WM_CLASS, then use Chrome's
        tab search to activate a tab whose title contains YouTube.
        """
        result = self._run([
            "xdotool", "search", "--onlyvisible", "--class", "chrome"
        ])
        windows = (
            list(dict.fromkeys(
                item.strip()
                for item in result.stdout.splitlines()
                if item.strip()
            ))
            if result and result.returncode == 0
            else []
        )

        if not windows:
            result = self._run([
                "xdotool", "search", "--onlyvisible", "--class", "chromium"
            ])
            windows = (
                list(dict.fromkeys(
                    item.strip()
                    for item in result.stdout.splitlines()
                    if item.strip()
                ))
                if result and result.returncode == 0
                else []
            )

        if not windows:
            return "No visible Chrome or Chromium window was found."

        active = self._run(["xdotool", "getactivewindow"])
        active_id = active.stdout.strip() if active and active.returncode == 0 else ""
        window_id = active_id if active_id in windows else windows[0]

        activate = self._run([
            "xdotool", "windowactivate", "--sync", window_id
        ])
        if activate is None or activate.returncode != 0:
            return "Unable to activate Chrome."

        # Chrome's Search Tabs shortcut. Filter for YouTube and select a match.
        self._run(["xdotool", "key", "--clearmodifiers", "ctrl+shift+a"])
        time.sleep(0.6)
        self._run([
            "xdotool", "type", "--clearmodifiers", "--delay", "60", "YouTube"
        ])
        time.sleep(1.0)
        self._run(["xdotool", "key", "--clearmodifiers", "Return"])
        time.sleep(0.8)

        # Read the active window ID and its title in separate xdotool calls.
        active = self._run(["xdotool", "getactivewindow"])
        if active is None or active.returncode != 0:
            return "Could not identify the selected Chrome tab."

        active_id = active.stdout.strip()
        title = self._run(["xdotool", "getwindowname", active_id])
        if (
            title is None
            or title.returncode != 0
            or "youtube" not in title.stdout.lower()
        ):
            return "I couldn't find an open YouTube tab in Chrome."

        return None

    def _youtube_browser_shortcut(self, key):
        """Activate a YouTube tab first, then send its playback shortcut."""
        error = self._activate_youtube_tab()
        if error:
            return error

        shortcut = self._run([
            "xdotool", "key", "--clearmodifiers", key
        ])
        if shortcut is None or shortcut.returncode != 0:
            return "Unable to send the YouTube keyboard shortcut."

        return None

    def _youtube_playback_action(self, action):
        """Control Chrome's YouTube media session, with a tab-targeted fallback."""
        result = self._run(["playerctl", "-l"])
        players = (
            [
                item.strip()
                for item in result.stdout.splitlines()
                if item.strip()
                and ("chrome" in item.lower() or "chromium" in item.lower())
            ]
            if result and result.returncode == 0
            else []
        )

        # Prefer the browser's media session; it does not depend on which tab is focused.
        for player in players:
            control = self._run(["playerctl", "-p", player, action])
            if control and control.returncode == 0:
                return None

        # If MPRIS is unavailable, find the YouTube tab and use YouTube's K shortcut.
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
            error = self._activate_youtube_tab()
            if error:
                return error
            result = self._run(["xdotool", "key", "--clearmodifiers", "ctrl+w"])
            if result is None or result.returncode != 0:
                return "Unable to close the YouTube tab."
            return "Closed the YouTube tab."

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
