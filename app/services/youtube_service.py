
import re
import requests

from flask import current_app


class YouTubeService:
    """
    Search YouTube videos using YouTube Data API v3.
    """

    API_URL = "https://www.googleapis.com/youtube/v3/search"

    def __init__(self):
        self.api_key = current_app.config.get("YOUTUBE_API_KEY")

        if not self.api_key:
            raise RuntimeError("YOUTUBE_API_KEY is not configured.")

    @staticmethod
    def is_youtube_request(message: str) -> bool:
        """
        Detect requests to search for or play YouTube videos.
        """

        if not isinstance(message, str):
            return False

        text = message.lower().strip()

        patterns = [
            r"^\s*(?:please\s+)?(?:play|watch)\s+.+$",
            r"\bfind\b.+\bvideos?\b",
            r"\bsearch\b.+\b(?:youtube|videos?)\b",
            r"\b(?:show|find)\b.+\b(?:youtube|videos?)\b",
            r"\byoutube\b.*\b(?:search|videos?|tutorials?)\b",
        ]

        return any(re.search(pattern, text) for pattern in patterns)

    @staticmethod
    def extract_search_query(message: str) -> str:
        """
        Remove playback/search commands from the user's message.
        """

        query = message.strip()

        prefixes = [
            r"^\s*please\s+",
            r"^\s*play\s+",
            r"^\s*watch\s+",
            r"^\s*find\s+",
            r"^\s*search\s+(?:youtube\s+for\s+|for\s+)?",
            r"^\s*show\s+",
        ]

        for pattern in prefixes:
            query = re.sub(pattern, "", query, count=1, flags=re.IGNORECASE)

        query = re.sub(
            r"\s+on\s+youtube\s*$",
            "",
            query,
            flags=re.IGNORECASE
        )

        query = re.sub(
            r"^\s*youtube\s+",
            "",
            query,
            flags=re.IGNORECASE
        )

        return query.strip() or "Python programming tutorial"

    def search_videos(self, query: str, max_results: int = 5) -> list:
        """
        Search YouTube and return embeddable video results.
        """

        if not isinstance(query, str) or not query.strip():
            raise ValueError("A search query is required.")

        params = {
            "part": "snippet",
            "q": query.strip(),
            "type": "video",
            "maxResults": max(1, min(max_results, 10)),
            "videoEmbeddable": "true",
            "safeSearch": "moderate",
            "key": self.api_key,
        }

        try:
            response = requests.get(
                self.API_URL,
                params=params,
                timeout=(5, 15)
            )

            response.raise_for_status()
            data = response.json()

        except requests.Timeout as exc:
            raise RuntimeError("YouTube search timed out.") from exc

        except requests.RequestException as exc:
            raise RuntimeError("Unable to connect to YouTube.") from exc

        videos = []

        for item in data.get("items", []):
            video_id = item.get("id", {}).get("videoId")
            snippet = item.get("snippet", {})

            if not video_id:
                continue

            videos.append({
                "video_id": video_id,
                "title": snippet.get("title", "Untitled video"),
                "description": snippet.get("description", ""),
                "channel": snippet.get("channelTitle", ""),
                "published_at": snippet.get("publishedAt", ""),
                "thumbnail": (
                    snippet.get("thumbnails", {})
                    .get("high", {})
                    .get("url")
                    or snippet.get("thumbnails", {})
                    .get("medium", {})
                    .get("url")
                    or snippet.get("thumbnails", {})
                    .get("default", {})
                    .get("url")
                ),
                "youtube_url": (
                    f"https://www.youtube.com/watch?v={video_id}"
                ),
                "embed_url": (
                    f"https://www.youtube.com/embed/{video_id}"
                ),
            })

        return videos
