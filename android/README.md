# JARVIS Android

Native Android client for the existing Flask + Groq Personal AI Assistant.

## Local Wi-Fi mode

The phone and Ubuntu laptop must be connected to the same trusted Wi-Fi network. The Flask server stays on the laptop; Groq requests use the laptop's internet connection.

1. Set a private `MOBILE_API_TOKEN` in the laptop's private `.env` file.
2. Start Flask with `JARVIS_HOST=0.0.0.0` to listen on the LAN interface.
3. Allow TCP port 8000 only from your trusted Wi-Fi subnet in the Ubuntu firewall.
4. Find the laptop's Wi-Fi IPv4 address with `hostname -I`.
5. In the Android app, enter `http://LAPTOP_LAN_IP:8000` and the same mobile token.
6. Tap **Save securely**, then **Test**.

Example local address: `http://192.168.1.100:8000` (replace with the laptop's actual address).

Generate a token locally:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Add it to the private `.env` file:

```env
MOBILE_API_TOKEN=<your-generated-token>
```

Restart Flask after changing the environment. Never commit the real token or Groq key.

### Local network security

The Android MVP permits HTTP for private-LAN development. Use it only on a trusted, password-protected Wi-Fi network; HTTP does not encrypt the bearer token in transit. Do not connect this HTTP configuration over public Wi-Fi, port-forward port 8000, or expose Flask directly to the internet. A later local HTTPS/VPN setup can encrypt remote access without public hosting.

The mobile API is deliberately separate from desktop-only endpoints. Do not expose `/api/system/control`, `/api/system/power`, or local-only planner endpoints to the network.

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

GitHub Actions builds and uploads the debug APK artifact on pushes to `mark-85-development`.

## App features

- Native Jetpack Compose interface with dark cyan JARVIS styling.
- Authenticated chat through `POST /api/mobile/chat`.
- Backend health check through `GET /api/mobile/health`.
- Mobile API token and backend URL stored using Android EncryptedSharedPreferences.
- Android speech recognition and native text-to-speech.
- Local exact alarm notifications using Android AlarmManager.
