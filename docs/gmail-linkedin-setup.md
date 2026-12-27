# Gmail read-only setup for LinkedIn notifications

JARVIS reads LinkedIn notification emails from Gmail. It does not send email, change Gmail messages, accept/decline LinkedIn requests, or send LinkedIn messages.

## 1. Create Google OAuth credentials

1. Open the Google Cloud Console and select or create a project.
2. Enable the **Gmail API** for that project.
3. Configure the OAuth consent screen. For personal use, keep the app in **Testing** and add your own Google account as a test user.
4. Create an OAuth Client ID with application type **Web application**.
5. Add this exact Authorized redirect URI:

   `http://127.0.0.1:8000/api/gmail/callback`

6. Download the OAuth client JSON file.

## 2. Store the client file locally

From the project root:

```bash
mkdir -p instance
cp /path/to/downloaded-client-secret.json instance/google_oauth_client.json
chmod 600 instance/google_oauth_client.json
```

The `instance/` directory is ignored by Git. Do not commit or share the OAuth client file or the generated Gmail token.

If the app uses a different local URL or port, set `GOOGLE_OAUTH_REDIRECT_URI` in `.env` and add the same URI in Google Cloud Console.

## 3. Install and connect

```bash
pip install -r requirements.txt
python main.py
```

Open JARVIS at `http://127.0.0.1:8000`, select **CONNECT GMAIL · READ ONLY**, and approve the requested Gmail read-only access.

The first sync records existing LinkedIn emails as the baseline. New LinkedIn notification emails are then reviewed by JARVIS. The monitor checks recent messages from LinkedIn senders; it does not access LinkedIn directly.

## Permission and privacy

The only Gmail OAuth scope requested is:

`https://www.googleapis.com/auth/gmail.readonly`

JARVIS cannot send, delete, archive, label, or modify Gmail messages with this scope. OAuth tokens and seen-message IDs are stored locally under `instance/` with owner-only file permissions. Keep the project bound to your local machine and protect your Ubuntu user account.

Connection-request recommendations are based only on details present in the notification email. Open the supplied LinkedIn profile link yourself to verify the person before deciding.
