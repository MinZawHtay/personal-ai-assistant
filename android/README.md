# JARVIS Android

Native Android client for the existing Flask + Groq Personal AI Assistant.

## Current MVP

- Native Jetpack Compose interface with the project's dark cyan JARVIS styling.
- Authenticated chat through `POST /api/mobile/chat`.
- Backend health check through `GET /api/mobile/health`.
- Mobile API token and backend URL stored with Android EncryptedSharedPreferences.
- Android speech recognition intent and native text-to-speech.
- Local exact alarm notifications using Android AlarmManager.

## Backend setup

On the Flask server, add a long random token to the private `.env` file:

```env
MOBILE_API_TOKEN=<a-long-random-secret-at-least-32-bytes>
```

Generate one locally with:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Restart Flask after changing the environment. Do not commit the real token or Groq key.

The mobile API is deliberately separate from desktop-only endpoints. Do not expose `/api/system/control`, `/api/system/power`, or the local-only planner endpoints to the public internet. Deploy the Flask service behind HTTPS and a firewall before connecting from outside your trusted network.

## Build a debug APK

Requirements: Android SDK, JDK 17, and Gradle 8.9.

From the repository root:

```bash
gradle -p android assembleDebug
```

APK output:

```
android/app/build/outputs/apk/debug/app-debug.apk
```

The GitHub Actions workflow also builds and uploads the debug APK as an artifact on pushes to `mark-85-development`.

## First launch

1. Install the APK.
2. Enter the HTTPS base URL of your Flask backend, without an API path (example: `https://jarvis.example.com`).
3. Paste the private mobile API token.
4. Tap **Save securely**, then **Test**.
5. Start chatting, use **Speak** for voice input, or tap **Speak reply** for spoken output.

The first alarm request may ask Android to grant exact-alarm access. Android notification permission is also required for alarm notifications.
