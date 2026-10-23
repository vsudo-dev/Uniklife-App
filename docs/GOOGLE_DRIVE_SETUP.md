# Google Drive for the LMS — setup guide

Owner / super admin only (permission `drive.manage`, flagged dangerous, never bundled into a group).

What it gives you in **Admin → Courses → edit a lesson → Pick from Google Drive**:

- connect your Google account once (OAuth 2.0 code flow, offline access, done server-side);
- search/browse Drive for a video (or use Google's own Picker), link it to the lesson;
- upload a video from the platform straight to Drive (resumable, chunked, pause/resume);
- check/change sharing ("anyone with the link can view") after an explicit confirmation;
- **import a copy to Cloudflare R2** so a popular lesson never depends on Drive quotas.

**Members never sign in to Google.** Only you do. Members watch a link-shared file through Google's
`/preview` player (web iframe, mobile WebView). If the file is not shared as "anyone with the link", Google
asks the member to log in — that is why the dialog flags unshared files and offers a one-click (confirmed) fix.

## 1. Choose a mode (decision tree)

`GOOGLE_DRIVE_MODE` selects the OAuth scopes and the dialog. Google's *publishing status* matters:
in **Testing** status refresh tokens **expire after 7 days** and only 100 test users are allowed, so the
connection would break weekly. Pick the mode that avoids that:

| Question | Answer | Use |
|---|---|---|
| Do you have a Google Workspace organisation, and are you signing in with a Workspace account? | Yes | **`internal`** — OAuth user type *Internal*. No verification, no 7-day expiry, full search. **Recommended.** |
| No Workspace; you want to publish to Production without Google's security review | — | **`picker`** — scope `drive.file` (non-sensitive) + Google Picker. You pick files in Google's own window; the app can only touch files you pick or upload. |
| No Workspace; you need in-app search across the whole Drive | — | **`readonly`** — scope `drive.readonly` (**restricted**). In Testing it works for up to 100 test users but tokens expire every 7 days. Production needs Google verification **and a paid third-party security assessment (CASA)**. |

Scopes requested: `openid email` + `drive.file` (all modes) + `drive.readonly` (`internal` and `readonly` only).
Switching mode later shows "Reconnect Google" (a new consent is needed).

`picker` mode has one deliberate exception to "no tokens in the browser": Google Picker requires a short-lived
(~40 min) access token, limited to `drive.file`, fetched on demand and held in memory only. The refresh token is
never sent to the browser in any mode.

## 2. Google Cloud (about 10 minutes)

1. console.cloud.google.com → create/select a project (e.g. "Uniklife").
2. **APIs & Services → Library**: enable **Google Drive API**. For picker mode also enable **Google Picker API**.
3. **OAuth consent screen**
   - `internal`: User type **Internal**. App name, support email, save. Add scopes `drive.file`, `drive.readonly`.
   - `picker`: User type **External**, add only `.../auth/drive.file`, then **Publish app** (Production). No review is needed for non-sensitive scopes.
   - `readonly`: User type **External**; while in **Testing** add the owner (and any other admin) under *Test users*.
4. **Credentials → Create credentials → OAuth client ID → Web application**
   - Authorised redirect URI (exact): `https://<your-app-domain>/google-drive/callback`
     (local dev: `http://localhost:3000/google-drive/callback`; register each one you use).
   - Copy the Client ID and Client secret.
5. Picker mode only: **Credentials → Create credentials → API key**; restrict it to the Picker API and to your
   app's HTTP referrers. The *App ID* is your Cloud project **number** (Project settings).

## 3. Secrets (Supabase → Edge Functions → Secrets). Never commit these.

```
GOOGLE_OAUTH_CLIENT_ID=...
GOOGLE_OAUTH_CLIENT_SECRET=...
GOOGLE_OAUTH_REDIRECT_URI=https://<your-app-domain>/google-drive/callback
GOOGLE_TOKEN_ENC_KEY=<random, >= 32 chars>      # openssl rand -base64 48 — losing/changing it forces a reconnect
GOOGLE_DRIVE_MODE=internal                       # internal | picker | readonly
GOOGLE_DRIVE_ALLOWED_ORIGINS=https://<your-app-domain>   # optional; defaults to the redirect URI's origin
GOOGLE_PICKER_API_KEY=...                        # picker mode only
GOOGLE_PICKER_APP_ID=<project number>            # picker mode only
```

Then (owner, when ready — not done by the build): apply migration `0286_google_drive.sql`, deploy the function
`google-drive` (`verify_jwt = false` is set in `config.toml`; the function authenticates and checks
`drive.manage` itself), and deploy the frontend (the CSP gained `www.googleapis.com`, `content.googleapis.com`,
`apis.google.com`).

## 4. First connection

Open a lesson → **Pick from Google Drive** → **Connect Google Drive** → approve every checkbox on Google's screen.
The dialog shows your email and mode. If it ever says **Reconnect Google**, the token expired (7-day Testing rule)
or was revoked — click it and approve again.

## 5. Playing for ~5,000 members

Three ways, chosen after you pick a video (the first is the default):

- **Stream from Drive (cached)** — *new, see [DRIVE_STREAMING.md](DRIVE_STREAMING.md).* Our own player plays the file's
  original bytes from Drive through a Cloudflare Worker (`backend/drive-proxy`) that caches 4 MiB blocks at the edge.
  No Google iframe, **the file need not be shared**, no copy is made. The lesson stores `drive://<fileId>?owner=<admin id>`
  with provider `drive_stream`. Only MP4 (H.264/AAC) and WebM stream; the dialog blocks MKV/AVI/WMV and warns on MOV.
  Needs the Worker deployed and the secrets in DRIVE_STREAMING.md; migration `0288`. Honest limit: Drive quotas still
  apply on a cold cache, and the connected Google app must be out of "Testing" or the refresh token dies every 7 days.

- **Play from Drive** (Google's iframe — secondary option now): the lesson stores `https://drive.google.com/file/d/<id>/view`; the player
  embeds `.../preview`. The file must be shared "anyone with the link". Google throttles very popular files
  ("too many users have viewed or downloaded this file") — there is no way around that on Drive's side.
  The dialog and lesson editor therefore carry the badge *Drive-hosted (may hit Google limits with many viewers)*.
- **Import to Cloudflare R2** (recommended for big audiences / popular lessons): copies the file in 8 MiB parts
  (Drive range read → R2 multipart), resumable and retried, tracked in `drive_r2_imports`. Needs R2 configured in
  Admin → Storage. The lesson is then linked to the R2 URL. Recommended for the biggest / most popular lessons and for formats browsers can't play. R2 is a plain public file URL, **not DRM**.
- Neither is DRM. For protected content use the secure lesson video (encrypted HLS + token Worker; built, not deployed).
- If an embed has not loaded in 8 seconds the member sees **Video is busy — Retry** (web and mobile).

## 6. Limitations

- `drive.readonly` is a Google *restricted* scope: Production use needs verification/security assessment. Avoid it unless needed.
- In `picker`/`drive.file` mode the app can read/share only files it created or you picked. Folder browsing and
  search are Google's Picker UI, not ours.
- Setting "anyone with the link" can be blocked by a Workspace admin policy or on Shared Drives; the dialog then
  says the account can't do that.
- The browser upload is an intentional exception to the "all uploads go to R2" rule, for admin LMS videos only.
- A lesson stores the Drive file id inside its link (no extra column); the display name is re-read from Drive when needed.
- The Drive iframe can't report playback progress or "ended" (same as other embeds); a Drive error page that does load
  is drawn by Google and can't be detected by us.
- Drive does not report the duration of every file immediately after upload; enter it by hand if blank.

## 7. Security notes

Refresh token: AES-256-GCM, key derived from `GOOGLE_TOKEN_ENC_KEY`, bound to the user id, stored in
`google_drive_connections` (RLS forced, all privileges revoked from `anon`/`authenticated`). OAuth `state` is an
authenticated-encrypted blob bound to the staff user, 10 minutes, with a PKCE S256 verifier. The redirect URI
comes from env only. CORS reflects only allow-listed origins. Tokens and Google error bodies are never logged or returned.
Every action checks `drive.manage`; connect, disconnect, upload, share-anyone and R2 import are written to `audit_logs`.
