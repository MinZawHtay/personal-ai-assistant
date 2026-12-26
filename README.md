# Personal AI Assistant

A private personal AI workspace built with Flask and Groq. Run it in your browser or launch it in a native Ubuntu desktop window with the same interface and backend.

## Preview

![Personal AI Assistant interface](screenshots/personal-ai-assistant.webp)

## Features

- **AI chat** — conversational assistance powered by the Groq API.
- **YouTube search** — find videos and tutorials with the YouTube Data API v3.
- **Desktop media controls** — interact with supported desktop media players and system audio tools.
- **JARVIS voice assistant** — British neural speech output, Chrome speech recognition, and an opt-in “Hey Jarvis” wake phrase.
- **Conversation controls** — start a fresh conversation.
- **Service health endpoint** — check which optional integrations are configured and available.
- **Responsive dark interface** — a focused workspace for everyday use.
- **Ubuntu desktop launcher** — open the existing app in a dedicated Chrome/Chromium app window.

## Tech Stack

- Python 3.12+
- Flask
- Groq Python SDK
- YouTube Data API v3
- Edge TTS (British English neural voice)
- Chrome Web Speech API (speech recognition)
- HTML, CSS, and JavaScript
- Ubuntu desktop utilities: `playerctl`, `pactl`, and `xdotool`
- Optional desktop shell: installed Google Chrome or Chromium in app mode

## Project Structure

```text
personal-ai-assistant/
├── app/
│   ├── __init__.py
│   ├── config.py
│   ├── ai/
│   │   ├── __init__.py
│   │   ├── assistant.py
│   │   └── client.py
│   ├── routes/
│   │   ├── __init__.py
│   │   └── chat.py
│   ├── services/
│   │   ├── __init__.py
│   │   ├── conversation.py
│   │   ├── youtube_service.py
│   │   └── desktop_service.py
│   ├── static/
│   │   ├── css/
│   │   │   └── style.css
│   │   └── js/
│   │       └── app.js
│   └── templates/
│       └── index.html
├── main.py
├── desktop.py
├── requirements.txt
├── requirements-desktop.txt
├── scripts/
│   └── install_desktop.sh
├── .env.example
└── .gitignore
```

## Requirements

- Python 3.12 or newer
- A [Groq API key](https://console.groq.com/keys)
- A [YouTube Data API v3 key](https://console.cloud.google.com/) (optional; required for YouTube search)
- Ubuntu or another Linux desktop for the optional desktop media controls

## Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/MinZawHtay/personal-ai-assistant.git
   cd personal-ai-assistant
   ```

2. Create and activate a virtual environment:

   ```bash
   python3 -m venv venv
   source venv/bin/activate
   ```

3. Install dependencies:

   ```bash
   pip install -r requirements.txt
   ```

4. Create your environment file:

   ```bash
   cp .env.example .env
   ```

5. Edit `.env` and add your API keys:

   ```env
   GROQ_API_KEY=your_groq_api_key_here
   GROQ_MODEL=openai/gpt-oss-20b
   SECRET_KEY=replace_with_a_long_random_secret

   # Optional: enables YouTube search
   YOUTUBE_API_KEY=your_youtube_api_key_here
   ```

   Keep your real `.env` file private. Never commit API keys or secrets.

## Desktop Utilities (Ubuntu)

Install the optional tools used by desktop media controls:

```bash
sudo apt update
sudo apt install playerctl pulseaudio-utils xdotool
```

Some desktop controls depend on the active media player's supported MPRIS commands and your desktop session.

## Run in a Browser

```bash
python main.py
```

Then open [http://127.0.0.1:8000](http://127.0.0.1:8000) in your browser.

## Run as an Ubuntu Desktop App

The desktop launcher starts the same Flask application and opens it in a dedicated Chrome/Chromium app window. This uses the same browser engine as your normal website, so the existing YouTube results list, video player, CSS, and JavaScript are retained. It does not replace the regular browser version.

1. Install Google Chrome or Chromium.
2. Make sure your project `.env` file is configured and the normal Python dependencies are installed.
3. Launch the desktop window:

   ```bash
   source venv/bin/activate
   python desktop.py
   ```

To add **Personal AI Assistant** to the Ubuntu applications menu:

```bash
bash scripts/install_desktop.sh
```

Then search for **Personal AI Assistant** in the applications menu. The installer uses the existing `venv/` environment and project folder, so keep both in place. The launcher creates a separate temporary Chrome profile for the desktop window and shuts down its local Flask server when the window closes.

## JARVIS Voice Assistant

The chat interface includes two voice controls:

- **Voice On / Voice Off** enables or disables spoken assistant replies.
- **Enable Hey Jarvis** requests microphone permission and starts continuous wake-phrase recognition. Say “Hey Jarvis”, then speak a command. Saying the wake phrase and command together is also supported.

The default speech is the British English neural voice `en-GB-RyanNeural`. Voice generation uses Edge TTS and requires internet access.

**Browser requirements and privacy:**
- Use Google Chrome or Chromium and allow microphone access for the local assistant page.
- Speech recognition uses the browser's Web Speech API. Chrome's recognition service may process microphone audio online; it is not guaranteed to be fully offline or locally processed.
- The wake phrase is opt-in and only listens while the assistant page is open and wake mode is enabled. Disable it with the same button when you do not want the microphone active.
- The assistant must remain open for wake-word detection. This is not a system-wide wake listener.

## API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/` | Web application |
| `POST` | `/api/chat` | Send a chat message |
| `POST` | `/api/voice` | Generate British neural speech audio (MP3) |
| `POST` | `/api/chat/new` | Start a new conversation |
| `GET` | `/api/health` | Check application and optional service availability |

### Chat request example

```bash
curl -X POST http://127.0.0.1:8000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message":"Help me organize my day"}'
```

## Example Prompts

- Help me organize my daily tasks.
- Explain this Python code.
- Find YouTube tutorials about Flask.
- Summarize the key steps for learning a new technology.

## Notes and Limitations

- YouTube search requires a valid YouTube Data API key.
- Some YouTube videos cannot be embedded by their owners; use the provided YouTube link when embedding is unavailable.
- Desktop controls require the relevant Linux utilities and a compatible media player.
- Media-player commands such as next or previous may not be supported by every player.
- Conversation history is held in the application's session/runtime and is not a permanent database-backed chat archive.

## Security

- Store API keys and the Flask secret in `.env`.
- Do not commit `.env` or share secrets in screenshots or logs.
- Use a strong, unique `SECRET_KEY`.
- This project is intended to run locally unless you add appropriate production security, HTTPS, and deployment configuration.

## License

No license file is currently included. All rights remain with the repository owner unless a license is added.

---

Built by [MinZawHtay](https://github.com/MinZawHtay).
