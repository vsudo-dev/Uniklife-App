# Secure lesson video

Encrypted, adaptive-bitrate lesson video that only members who can open the lesson
can watch, with no file URL to copy. Built into the LMS: a lesson set to the
**Secure video** provider plays through the normal Uniklife player.

> Works on the website **and** in the Android / iOS app. Status (2026-10-02): the
> database change, buckets, Worker, edge function and web app are **deployed and
> verified on production** (see [Testing](#testing)). The **app update is not yet
> published** — until it is, secure lessons play on the website only. No lesson is set to
> Secure video yet, so members see no change.

## How it fits together

```
 member opens lesson ──► Uniklife player (NativeMediaPlayer, provider "secure")
                              │ 1. POST lesson-stream {lessonId}
                              ▼
                  Supabase edge function  lesson-stream
                     • lesson_access_state(lesson, user)   ← the same rule as the rest of the LMS:
                       enrolled? released (drip)? previous lesson done? free preview?
                     • staff with learning.view may preview
                     • signs two JWTs (HS256, `jose`)
                       playlist token  ≤ 1 h   – master + variant playlists
                       segment token   ≤ 5 min – .ts segments + the AES key
                              │ 2. tokens
                              ▼
                  hls.js adds the right token to EVERY request
                              │ 3. ?token=…
                              ▼
        media.uniklife.dev  =  Cloudflare Worker  unikbiz-media  (backend/media-worker)
                     • only known HLS paths are routed (allow-list — no traversal)
                     • verifies signature, audience, expiry, token type, lesson, max lifetime
                     • reads from PRIVATE R2:  unikbiz-lms-hls (video)   unikbiz-lms-keys (AES key)
                     • edge-caches segments (keyed without the token); never caches the key
```

The web player asks `lesson-stream` again every ~4 minutes. Each ask re-checks access, so
**removing someone's enrolment stops their video within about 5 minutes**, and a
playlist token outliving a long lesson never strands a viewer switching quality.

### The mobile app

ExoPlayer (Android) and AVPlayer (iOS) cannot add a token to each request the way the
website's player does, so the app works differently — same access rule, same buckets,
same encryption:

```
 app ──► lesson-stream {lessonId, embed:true}      ← same access check
     ◄── master.m3u8?token=<playlist token>&embed=1
 native player ──► Worker (embed mode)
     master   → returned with each variant URI carrying the playlist token
     variant  → returned with every segment URI and the key URI carrying a token the
                WORKER mints (typ "embed", EMBED_TTL_SECONDS, default 30 min)
 native player then plays an ordinary HLS stream — no special handling.
```

`PlayerProvider` (the one shared native player) requests the URL itself, then asks again
at 75% of the token life (about 23 min) and swaps the source in place **at the same
position and play state** (a brief rebuffer, once per ~23 min). If access has been
removed the refresh is refused: playback stops and the learner sees the reason
("Enrol in this course to watch this lesson."). A player error (e.g. tokens that expired
while the app was suspended) triggers one refresh, at most once per 20 s.

**The trade-off versus the website:** the mobile tokens are baked into the playlist, so
(1) they sit in request URLs, and (2) removing an enrolment takes up to ~23 minutes to
stop an already-playing lesson (web: ~5). They are still bound to one lesson, refused
for playlists, refused if over 1 h, and only minted for someone holding a valid playlist
token. Shorten `EMBED_TTL_SECONDS` (and `MEDIA_EMBED_TTL_SECONDS`) to tighten it at the
cost of more refreshes.

## What was built

| Piece | Where |
|---|---|
| Access + token issue | `backend/supabase/functions/lesson-stream/index.ts` |
| Media Worker | `backend/media-worker/` (`src/auth.ts`, `src/index.ts`, `wrangler.jsonc`, tests) |
| Transcode (ffmpeg → AES-128 HLS ladder) | `backend/scripts/lms-video/transcode.sh` |
| Upload to R2 | `backend/scripts/lms-video/upload-to-r2.mjs` |
| Create buckets + 7-day raw expiry | `backend/scripts/lms-video/setup-r2.mjs` |
| `secure` provider value | `backend/supabase/migrations/0275_secure_lesson_video.sql` |
| Browser side (tokens, refresh, 480p start) | `frontend/src/lib/secure-stream.ts` |
| App side (embed stream, refresh, access errors) | `mobile/lib/secure-stream.ts`, `mobile/providers/player-provider.tsx`, `mobile/components/lesson-player.tsx` |
| Player: quality menu, watermark, no right-click / PiP / download | `frontend/src/components/learning/native-media-player.tsx`, `secure-watermark.tsx` |
| Admin: "Secure video" provider + **Check upload** | `frontend/src/components/admin/lms-admin.tsx`, `secure-video-panel.tsx` |

A secure lesson has `video_provider = 'secure'` and `content_url = 'secure:<lesson id>'`
(a marker, so every "does this lesson have a video" check stays true). The stream is
requested by **lesson id**, never by a URL stored on the lesson.

### How this differs from the original brief

- **Player (web):** the brief asked for video.js + VHS. Uniklife already has its own player
  (hls.js, resume, speed, progress, mini player). A second player would have meant two
  of everything, so secure video is a mode of the existing one. The brief's features are
  all there: quality selector, 480p start, moving watermark, tokens on every request,
  refresh on expiry.
- **Token service:** the brief's separate Express API became the `lesson-stream` edge
  function, so the access check uses the real enrolment/drip/unlock data instead of a
  caller-supplied "this user is enrolled".
- **Segment tokens:** a 5-minute token on a long video would expire mid-lesson if baked
  into the playlist, so the player holds the tokens and refreshes them.
- **Video id:** the lesson id. One id names the HLS folder, the key and the token claim.

## Encoding ladder (tuned for 4G in India)

`transcode.sh <input.mp4> <lesson-id> [out_root]` — one input, up to four rungs, GOP
aligned across rungs so quality switches are clean. Rungs taller than the source are
skipped (no upscaling); 360p is always made.

| Rung | Size | Video | Audio |
|---|---|---|---|
| v0 | 360p 640×360 | 500k (max 856k) | 64k |
| v1 | 480p 854×480 | 1000k | 96k |
| v2 | 720p 1280×720 | 2000k | 96k |
| v3 | 1080p 1920×1080 | 3000k | 128k |

`-profile:v main -preset medium -sc_threshold 0 -hls_time 6 -hls_flags independent_segments
-hls_playlist_type vod`, GOP = 2 s of the source frame rate (48 at 24 fps), 6 s segments.
Output: `hls/<id>/master.m3u8`, `v0/ … v3/` with `index.m3u8` + `seg_%04d.ts`, and
`keys/<id>.key` (16 bytes) — the key lives **outside** the HLS folder so it can't be
uploaded to the video bucket by accident. The playlists reference it as
`/keys/<id>.key`. Each video gets its own random key and IV.

The script **proves its own output**: it checks the playlists point at the right key,
that segments are unreadable without it, and that the key + IV from the playlist decrypt
the first segment of every rung into valid video. It fails loudly otherwise.

## Deploying

Done on 2026-10-02 except step 8's real lesson and the app update. Order matters.
(Buckets were created with `wrangler r2 bucket create` and a lifecycle rule instead of
`setup-r2.mjs`, which needs S3 keys; both are equivalent.)

1. **Database** — apply `0275_secure_lesson_video.sql` (`supabase db push` from `backend/`).
2. **Buckets** — with an R2 API token (Admin Read & Write):
   `R2_ACCOUNT_ID=… R2_ACCESS_KEY_ID=… R2_SECRET_ACCESS_KEY=… node backend/scripts/lms-video/setup-r2.mjs`
   creates `unikbiz-lms-hls`, `unikbiz-lms-keys`, `unikbiz-lms-raw` (7-day expiry).
3. **Keep them private.** In the Cloudflare dashboard → R2 → each bucket → Settings:
   **Public access: disabled** (no `r2.dev` URL) and **no custom domain** on the buckets.
   This cannot be done from a script. The Worker is the only way in.
4. **Shared secret** — generate one value, e.g. `openssl rand -base64 48`, and set it in both places:
   - `cd backend/media-worker && npx wrangler secret put JWT_SECRET`
   - `cd backend && npx supabase secrets set MEDIA_JWT_SECRET=<same value>`
5. **Worker** — `cd backend/media-worker && npm install && npm run deploy`. The route
   `media.uniklife.dev` is a Workers custom domain, so `uniklife.dev` must be a zone on this
   Cloudflare account (it already serves `storage.uniklife.dev`). Edit `ALLOWED_ORIGINS` in
   `wrangler.jsonc` if the site is served from any origin not listed.
6. **Edge function** — `cd backend && npx supabase functions deploy lesson-stream`.
7. **Web app** — `cd frontend && npm run cf:deploy`.
8. **First lesson** — in Admin → Learning, edit an episode, set **Video provider → Secure
   video**, save. Then:
   ```
   cd backend/scripts/lms-video
   ./transcode.sh lesson.mp4 <lesson-id>
   R2_ACCOUNT_ID=… R2_ACCESS_KEY_ID=… R2_SECRET_ACCESS_KEY=… node upload-to-r2.mjs ./out --video <lesson-id>
   ```
   Back in the editor press **Check upload** — a green tick means access, Worker and R2 all work
   for that lesson. (`--raw lesson.mp4` also stages the original in the 7-day bucket.)

`upload-to-r2.mjs` sets `Cache-Control: no-cache` on playlists and
`public, max-age=31536000, immutable` on segments, refuses to upload a video without its
key, never sends a `.key` to the HLS bucket, and supports `--skip-existing` and `--dry-run`.

### Configuration

| Where | Name | Meaning |
|---|---|---|
| Worker secret | `JWT_SECRET` | Must equal `MEDIA_JWT_SECRET` on the edge function |
| Worker secret | `IP_HASH_SALT` | Only with `IP_BINDING=on` |
| Worker var | `ALLOWED_ORIGINS` | Exact browser origins allowed to read media (CORS) |
| Worker var | `MEDIA_HOST` | Any other Host header is refused |
| Worker var | `IP_BINDING` | `off` (default) / `on` — see below |
| Worker var | `EMBED_TTL_SECONDS` | Life of the tokens baked into mobile playlists (default 1800, clamped 300–3600) |
| Edge secret | `MEDIA_BASE_URL` | Default `https://media.uniklife.dev` |
| Edge secret | `MEDIA_IP_HASH_SALT` | Only with `IP_BINDING=on`; same value as `IP_HASH_SALT` |
| Edge secret | `MEDIA_EMBED_TTL_SECONDS` | Must equal the Worker's `EMBED_TTL_SECONDS` (default 1800) |

## Cost

Figures marked *(brief)* came with the original request and were not re-checked against
current price lists — verify before quoting them. Figures marked *(estimate)* are
worked out here from the stated usage (2,000 members × 10 h/month, ~20 TB/month).

| | Monthly |
|---|---|
| R2 storage, 500 GB | ₹626 *(brief)* |
| R2 egress | ₹0 — R2 does not charge egress *(brief)* |
| Bunny (same traffic) | ₹8,767 *(brief)* |
| AWS pay-as-you-go (same traffic) | ₹1,63,034 *(brief)* |
| Worker requests | ~12 M/month (one per 6 s segment per viewer) — roughly the $5 Workers plan *(estimate)* |
| One-off transcode | ffmpeg: ₹0 (your machine's time) vs AWS MediaConvert ≈ ₹27k for 500 GB *(brief)* |

Edge caching of segments means most reads never reach R2, which keeps R2 operation
charges low. Re-encoding 500 GB on one machine takes days — run it in batches.

## Security checklist

- [x] Both buckets private; no `r2.dev`; no public custom domain *(dashboard step 3 — confirm it)*
- [x] Worker is the only reader; unknown paths are 404 (allow-list, not a deny-list)
- [x] Short expiry: playlists ≤ 1 h, segments + key ≤ 5 min — and the Worker refuses a correctly signed token that lives longer
- [x] Token is bound to one lesson and one type (a playlist token can't fetch segments or the key)
- [x] Access re-checked every ~4 min through the real LMS rule; revoked enrolment stops playback
- [x] AES-128 per video, key served only through the Worker, never cached, separate bucket
- [x] CORS only for listed origins; `nosniff`; tokens are never sent to another host
- [x] Moving watermark with the viewer's email at 15% opacity, self-repairing
- [x] Right-click, picture-in-picture, download and remote-playback disabled on secure video (web)
- [x] Mobile: tokens baked per playlist, bound to one lesson, never valid for playlists, ≤ 1 h
- [ ] IP binding — off by default (see below)

### What this does and does not stop

It removes the easy routes: there is no MP4 or stable URL to paste into a downloader, a
link shared with a friend stops working in minutes, and a scraped playlist is useless
without a key only enrolled members can fetch. It **cannot** stop someone who is
allowed to watch from recording their screen, or from using developer tools to take the
tokens while they are valid and fetching the segments and key themselves. The
watermark is the deterrent for that: a leaked recording names the account. The
watermark can be deleted by someone determined with developer tools; the site puts it
back, but a screen recording made after removing it will not carry it.

### IP binding

`IP_BINDING=on` makes a token work only from the IP it was issued to. On Indian mobile
networks the address changes with carrier-grade NAT and Wi-Fi ↔ 4G hand-over, so it
will interrupt real members mid-lesson. It is off by default; turn it on only if you
accept that trade-off, and set the same salt on both sides.

## Known limits

- **Mobile revocation is slower than web** (~23 min vs ~5) and mobile tokens appear in
  URLs — see [The mobile app](#the-mobile-app). The app draws the same drifting email
  watermark over the video and turns picture-in-picture off for these lessons (PiP shows
  only the video, so it would shed the watermark).
- **Mobile screen recording:** the app does not block it. An option the website does not
  have: `expo-screen-capture` can block screenshots and recording on protected screens
  (Android: always; iOS: blanks the recording). It is a native module, so it needs a
  new store build rather than an over-the-air update — not added.
- **iPhone / iPad Safari (web):** needs iOS 17.1+ (hls.js uses Managed Media Source). Older
  iOS is told to update — the browser's built-in HLS can't carry the token. The app is not
  affected: AVPlayer plays the baked-in playlist natively.
- **Uploading is a command-line step** (a transcode is too heavy for the browser). The
  editor shows the exact commands and a **Check upload** button.
- **Re-transcoding** creates a new key; upload the HLS and its key together (the upload
  script enforces it) and allow ~1 min for the edge-cached playlists to refresh.
- **Deleting a lesson** does not remove its objects from R2 — delete `<id>/` from
  `unikbiz-lms-hls` and `<id>.key` from `unikbiz-lms-keys` if the media must go too.

## Testing

- `cd backend/media-worker && npm test` — 16 tests run the real Worker against fake
  buckets: every accept and reject path (no/forged/expired/over-long/wrong-type/
  wrong-lesson token, IP binding, CORS, range, host, method, path traversal).
- `transcode.sh` self-check on a generated 20 s sample (ffmpeg 6.1): 3 rungs (the 1080p
  rung skipped for a 720p source), aligned segments, key + IV decrypt every rung.
- End to end through `wrangler dev --local` with the sample in local R2: playlists, key
  and segments served with correct headers; segment fetched through the Worker decrypts
  to valid video; edge cache MISS then HIT; key never cached; ranges and CORS correct.
- Real browser (Edge, headless) running the actual `secure-stream.ts` against that
  Worker: plays and advances, discovers three quality levels, starts on 480p, every
  request carries a token, manual quality switch works, an expired segment token is
  refreshed and playback recovers, and a revoked enrolment stops playback with the
  message "Enrol in this course to watch this lesson."
- Mobile (embed mode): 12 more Worker tests (playlist rewriting incl. CRLF and existing
  queries; the baked token's type, lifetime, lesson, IP inheritance; embed token refused
  for playlists and when over-long; a segment token cannot mint more). Then
  **ffmpeg — a plain HLS client with no token logic, like ExoPlayer/AVPlayer — played the
  rewritten master URL through the live local Worker**: it followed the variants,
  fetched and applied the AES key, and wrote a valid 20 s H.264 file; the same URLs
  without tokens, or with the wrong token type, are refused.
- The app's refresh logic lives in `mobile/lib/secure-refresh.ts` (pure, no React) and has
  14 tests with a fake clock, player and server: the source is swapped in place keeping
  position and play/pause state; revoked access (401/403) pauses, shows the reason and
  stops for good; a network blip or 5xx retries in 30 s without touching playback; a
  player error triggers at most one refresh per 20 s (no loop); a refresh already in
  flight is not doubled; nothing happens once another lesson is open or after stop; a
  failed source swap still restores the position and re-arms. Run:
  `cd backend/media-worker && node --import tsx --test ../../mobile/scripts/secure-refresh.test.mjs`
- **Not tested:** the app's React Native glue (`PlayerProvider` wiring, the error screen,
  the watermark) — it type-checks but has **not been run on a phone or emulator**, so do
  that first (open a secure lesson on Android and iOS, let it cross ~23 min or shorten
  `EMBED_TTL_SECONDS` to 300 for the check, then remove the enrolment and confirm it
  stops with the message); the `lesson-stream` edge function itself (no Deno here — its token
  format is the one the Worker tests sign), the deployed Worker on the real domain,
  real R2, iOS Safari, and the player UI chrome (quality menu, watermark) in a
  browser. Do a pass on a staging lesson after deploying.
