
import json
import os
import re
import shutil
import subprocess
import time
from urllib.request import urlopen
from urllib.error import URLError, HTTPError


class DesktopService:

    # Common desktop applications and their Linux window classes.
    APPLICATIONS = {
        "chrome": {
            "commands": ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser"),
            "classes": ("Google-chrome", "google-chrome", "Chromium", "chromium"),
        },
        "firefox": {
            "commands": ("firefox",),
            "classes": ("firefox", "Firefox"),
        },
        "telegram": {
            "commands": ("telegram-desktop", "telegram", "Telegram"),
            "classes": ("Telegram", "telegram-desktop", "telegram"),
            "fallback": ("flatpak", "run", "org.telegram.desktop"),
        },
        "terminal": {
            "commands": ("gnome-terminal", "x-terminal-emulator", "xfce4-terminal"),
            "classes": ("Gnome-terminal", "gnome-terminal", "Xfce4-terminal"),
        },
        "calculator": {
            "commands": ("gnome-calculator", "kcalc"),
            "classes": ("Gnome-calculator", "gnome-calculator", "kcalc"),
        },
        "files": {
            "commands": ("nautilus", "thunar", "dolphin"),
            "classes": ("Nautilus", "Thunar", "Dolphin"),
        },
        "text editor": {
            "commands": ("gnome-text-editor", "gedit", "mousepad"),
            "classes": ("gnome-text-editor", "Gedit", "Mousepad"),
        },
        "vs code": {
            "commands": ("code",),
            "classes": ("Code", "code"),
        },
    }

    APP_ALIASES = {
        "google chrome": "chrome",
        "google-chrome": "chrome",
        "chromium browser": "chrome",
        "visual studio code": "vs code",
        "vscode": "vs code",
        "code editor": "vs code",
        "file manager": "files",
        "file explorer": "files",
        "text editor": "text editor",
        "gnome terminal": "terminal",
    }

    @classmethod
    def _parse_application_request(cls, message):
        match = re.fullmatch(
            r"(?:please\s+)?(open|launch|start|close|quit|exit)\s+(?:the\s+)?(.+?)(?:\s+software|\s+application|\s+app)?",
            message.strip().lower(),
        )
        if not match:
            return None
        action, requested_name = match.groups()
        app_name = cls.APP_ALIASES.get(requested_name, requested_name)
        if app_name not in cls.APPLICATIONS:
            return None
        return ("open" if action in ("open", "launch", "start") else "close", app_name)

    def _open_application(self, app_name):
        app = self.APPLICATIONS[app_name]
        executable = next((shutil.which(name) for name in app["commands"] if shutil.which(name)), None)
        launch_command = [executable] if executable else None
        if not launch_command and app.get("fallback"):
            fallback_executable = shutil.which(app["fallback"][0])
            if fallback_executable:
                launch_command = [fallback_executable, *app["fallback"][1:]]
        if not launch_command:
            return f"{app_name.title()} is not installed or its launch command was not found."
        try:
            subprocess.Popen(
                launch_command,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
            )
            return f"Opened {app_name.title()}."
        except OSError as error:
            return f"Unable to open {app_name.title()}: {error}"

    def _close_application(self, app_name):
        app = self.APPLICATIONS[app_name]
        closed = 0
        for window_class in app["classes"]:
            result = self._run([
                "xdotool", "search", "--onlyvisible", "--class", window_class
            ])
            if result is None or result.returncode != 0:
                continue
            for window_id in result.stdout.splitlines():
                window_id = window_id.strip()
                if not window_id:
                    continue
                title = self._run(["xdotool", "getwindowname", window_id])
                window_title = title.stdout.strip().lower() if title and title.returncode == 0 else ""
                # Never close the browser window hosting this assistant.
                if "personal ai assistant" in window_title:
                    continue
                close_result = self._run(["xdotool", "windowclose", window_id])
                if close_result and close_result.returncode == 0:
                    closed += 1
        if closed:
            return f"Closed {app_name.title()} ({closed} window(s))."
        return (
            f"I couldn't find an open {app_name.title()} window to close. "
            "The Personal AI Assistant window is protected."
        )

    def _handle_application_request(self, request):
        action, app_name = request
        if action == "open":
            return self._open_application(app_name)
        return self._close_application(app_name)

    @staticmethod
    def is_system_monitor_request(message):
        text = message.lower().strip()
        phrases = (
            "how many apps are open", "how many applications are open",
            "which apps are open", "which applications are open",
            "which apps are running", "what apps are running",
            "show running apps", "list running apps", "show open apps",
            "which software uses the most ram", "which app uses the most ram",
            "which software uses most memory", "which app uses most memory",
            "top memory usage", "show top 5 memory", "show memory usage",
            "ram usage", "memory usage", "how much ram is free",
            "how much memory is free", "system resources", "cpu usage",
            "show cpu usage", "system status",
        )
        if text in phrases:
            return True
        app_question = (
            ("how many" in text or "which" in text or "what" in text or "show" in text or "list" in text)
            and any(word in text for word in ("app", "application", "software", "program", "window"))
            and any(word in text for word in ("open", "opened", "running", "currently"))
        )
        memory_question = (
            any(word in text for word in ("memory", "ram"))
            and any(word in text for word in ("which", "highest", "high", "most", "top", "usage", "using", "uses"))
        )
        return app_question or memory_question

    def _get_open_applications(self):
        result = self._run(["wmctrl", "-lpG"])
        if result is None or result.returncode != 0:
            result = self._run(["xdotool", "search", "--onlyvisible", "--name", ".*"])
            if result is None or result.returncode != 0:
                return None
            window_ids = result.stdout.splitlines()
        else:
            window_ids = [line.split()[0] for line in result.stdout.splitlines() if line.split()]

        applications = {}
        for window_id in window_ids:
            title = self._run(["xdotool", "getwindowname", window_id])
            klass = self._run(["xprop", "-id", window_id, "WM_CLASS"])
            if not title or title.returncode != 0:
                continue
            app_name = "Unknown application"
            if klass and klass.returncode == 0 and "=" in klass.stdout:
                class_value = klass.stdout.split("=", 1)[1].strip()
                quoted = re.findall(r'"([^"]+)"', class_value)
                if quoted:
                    app_name = quoted[-1]
            applications.setdefault(app_name, set()).add(title.stdout.strip() or "(untitled window)")
        return applications

    def _get_memory_processes(self, limit=5):
        result = self._run([
            "ps", "-eo", "comm=,rss=", "--sort=-rss"
        ], timeout=8)
        if result is None or result.returncode != 0:
            return None
        totals = {}
        for line in result.stdout.splitlines():
            parts = line.strip().rsplit(None, 1)
            if len(parts) != 2:
                continue
            name, rss_text = parts
            try:
                rss_kb = int(rss_text)
            except ValueError:
                continue
            totals[name] = totals.get(name, 0) + rss_kb
        return sorted(totals.items(), key=lambda item: item[1], reverse=True)[:limit]

    def get_system_report(self):
        applications = self._get_open_applications()
        memory = self._get_memory_processes()
        free = self._run(["free", "-h"])
        cpu = self._run(["uptime"])
        lines = ["**Ubuntu system report**"]
        if applications is None:
            lines.append("Could not read open desktop windows (install wmctrl or check xdotool).")
        else:
            lines.append(f"**Open windows:** {sum(len(windows) for windows in applications.values())}")
            lines.append(f"**Applications with visible windows:** {len(applications)}")
            for name, windows in sorted(applications.items()):
                lines.append(f"- {name}: {len(windows)} window(s)")
        if free and free.returncode == 0:
            memory_line = next((line for line in free.stdout.splitlines() if line.strip().startswith("Mem:")), None)
            if memory_line:
                parts = memory_line.split()
                if len(parts) >= 7:
                    lines.append(f"**RAM:** total {parts[1]}, used {parts[2]}, free {parts[3]}, available {parts[6]}")
        if memory is not None:
            lines.append("**Top memory-consuming process groups (RSS combined):**")
            for name, rss_kb in memory:
                lines.append(f"- {name}: {rss_kb / 1024:.0f} MB")
        else:
            lines.append("Could not read process memory usage.")
        if cpu and cpu.returncode == 0:
            lines.append(f"**System load:** {cpu.stdout.strip()}")
        return "\\n".join(lines)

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
            command = [chrome]
            profile_dir = os.environ.get("PERSONAL_AI_CHROME_PROFILE")
            if profile_dir:
                command.append(f"--user-data-dir={profile_dir}")
            command.extend(["--remote-debugging-port=9222", "--new-tab", url])
            subprocess.Popen(
                command,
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

        normalized = message.lower().strip()
        return (
            normalized in commands
            or DesktopService._parse_application_request(normalized) is not None
        )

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

    
    def _get_youtube_targets(self):
        """Return open YouTube page targets from this assistant's Chrome CDP."""
        try:
            with urlopen("http://127.0.0.1:9222/json", timeout=2) as response:
                targets = json.loads(response.read().decode("utf-8"))
            return [
                target for target in targets
                if target.get("type") == "page"
                and "youtube.com" in target.get("url", "").lower()
            ]
        except (URLError, HTTPError, TimeoutError, OSError, ValueError):
            return []

    def _activate_youtube_tab(self):
        """Activate an actual YouTube tab by URL through Chrome DevTools Protocol."""
        targets = self._get_youtube_targets()
        if not targets:
            return (
                "I couldn't find an open YouTube tab in the assistant's Chrome "
                "session. Open the video from this assistant, then try again."
            )
        target = next(
            (item for item in targets if "/watch" in item.get("url", "")),
            targets[0],
        )
        target_id = target.get("id")
        if not target_id:
            return "Found a YouTube tab, but Chrome did not provide its tab ID."
        try:
            with urlopen(
                f"http://127.0.0.1:9222/json/activate/{target_id}", timeout=2
            ):
                pass
        except (URLError, HTTPError, TimeoutError, OSError):
            return "Found the YouTube tab, but couldn't activate it."
        self._active_youtube_target_id = target_id
        return None

    def _close_youtube_tab(self):
        """Close only a YouTube tab identified through CDP."""
        targets = self._get_youtube_targets()
        if not targets:
            return "I couldn't find an open YouTube tab in the assistant's Chrome session."
        target = next(
            (item for item in targets if "/watch" in item.get("url", "")),
            targets[0],
        )
        try:
            with urlopen(
                f"http://127.0.0.1:9222/json/close/{target['id']}", timeout=2
            ):
                pass
            return "Closed the YouTube tab."
        except (KeyError, URLError, HTTPError, TimeoutError, OSError):
            return "Found the YouTube tab, but couldn't close it."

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

        application_request = self._parse_application_request(text)
        if application_request:
            return self._handle_application_request(application_request)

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
            return self._close_youtube_tab()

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
