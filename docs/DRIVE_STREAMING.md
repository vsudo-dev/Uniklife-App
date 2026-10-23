# Streaming lessons from Google Drive through our own player

Status: built and tested against in-memory fakes. **Not deployed. Migration `0288` not applied. No secrets set.**
Nothing here has run against real Google or real Cloudflare yet — see "What is not verified".

## What it does

A lesson with provider `drive_stream` plays the Drive file's **original bytes** in Uniklife's own player (web `<video>`,
mobile expo-video). No Google iframe, the file does **not** have to be shared, no copy is made. A Cloudflare Worker
(`backend/drive-proxy`, `drive.uniklife.dev`) serves the bytes with HTTP Range and caches them at the edge so thousands of
members do not each hit Drive.

```
 member's player ──(1) lesson-stream {lessonId}──▶ Supabase edge fn  ── lesson_access_state() (same rule as every lesson)
        │                                              │  registered file? Google connection alive? → signs JWT (2 h)
        │◀───────── https://drive.uniklife.dev/drive/<fileId>?token=… ─┘
        │
        └─(2) GET Range: bytes=…──▶ drive-proxy Worker ──▶ verify token (file bound) ──▶ blocks:
                                         │   Cache API (per colo) ─ hit ─▶ slice ─▶ 206
                                         │   [optional R2 tier]   ─ hit ─▶ slice ─▶ 206
                                         └─ miss ─▶ google-drive edge fn (proxy_token, DRIVE_PROXY_SECRET)
                                                    ─▶ Drive files.get?alt=media  Range: one 4 MiB block ─▶ cache ─▶ 206
```

### Why a new Worker (not `media-worker`)

`backend/media-worker` is an HLS-from-R2 Worker: its router is an allow-list of HLS paths, it binds two R2 buckets, and it is
built but not deployed. Drive streaming needs a different token (file-bound), a different upstream (Google), a secret that
can mint Google access (`DRIVE_PROXY_SECRET`) and a different failure model. Folding it in would couple two
unrelated features' deploys and put a Google-capable secret in the video Worker. So: a **sibling Worker**, same
conventions (jose-compatible HS256 JWT, issuer `unikbiz-lms`, custom domain only, `workers_dev` off, deny-by-default
router) but **audience `unikbiz-drive` and its own signing secret**, so a media token can never be replayed here or the
other way round. The access gate is *not* duplicated: the existing `lesson-stream` edge function now mints both kinds.

## Pieces

| Piece | File |
|---|---|
| Worker | `backend/drive-proxy/src/{index,drive,blocks,token}.ts`, `wrangler.jsonc` |
| Mint (access gate) | `backend/supabase/functions/lesson-stream/index.ts` (provider `drive_stream`) |
| Google access for the Worker | `backend/supabase/functions/google-drive/index.ts` actions `proxy_token`, `register_stream` |
| Lesson marker + format rules | `backend/supabase/functions/_shared/drive-stream.ts` (mirrored in `frontend/src/lib/google-drive.ts`) |
| Migration | `backend/supabase/migrations/0288_drive_stream.sql` |
| Web player | `frontend/src/lib/drive-stream.ts`, `components/learning/native-media-player.tsx` |
| Admin | `components/admin/google-drive-dialog.tsx` (choice), `drive-stream-panel.tsx`, `lms-admin.tsx` |
| Mobile | `mobile/providers/player-provider.tsx` (`driveStream`), `mobile/lib/lms.ts` |
| Tests | `frontend/src/lib/drive-proxy.test.ts` (vitest), `backend/drive-proxy/test/worker.test.ts` (node:test) |

## Security model

- **The token binds everything.** JWT HS256, `iss unikbiz-lms`, `aud unikbiz-drive`, `typ drive`, claims `sub` (member),
  `vid` (lesson), `fid` (the one Drive file), `own` (which admin's Google access reads it), `exp - iat <= 6 h` (default 2 h,
  `DRIVE_STREAM_TTL_SECONDS`, enforced by the Worker as well as at mint). The Worker serves `/drive/<fid>` **only if
  `fid` equals the claim**. There is no way to name another file.
- **Minted only after the access rule.** `lesson-stream` runs `lesson_access_state()` (enrolment, free preview, drip,
  sequential unlock, audience) and lets staff with `learning.view` preview. Members outside the audience get no token and
  therefore no bytes. The player re-asks at 80 % of the token's life, which re-checks access, so removing an enrolment
  stops playback within about 2 hours at worst (shorten `DRIVE_STREAM_TTL_SECONDS` to tighten; floor is 15 minutes).
- **Not an open proxy: two locks.** (1) the token names one file; (2) a file can only be streamed if it is in
  `drive_stream_files`, a registry written **only** by the `google-drive` function (`register_stream`, requires
  `drive.manage`, also checks the format). Without (2), anyone able to edit a lesson could type `drive://<any id>?owner=<admin>`
  and read whatever that Google account can reach. The table is RLS-forced with all privileges revoked from
  `anon`/`authenticated`.
- **The refresh token never leaves the edge function.** The Worker asks `google-drive` for a short-lived access token
  (`proxy_token`, header `x-internal-secret` = `DRIVE_PROXY_SECRET`, constant-time compared; that is the only action
  reachable without a staff session). The Worker keeps it in isolate memory only (never the Cache API, never logged),
  refreshes on a 401, and treats `invalid_grant` (edge returns 409; the function also marks the connection revoked) as
  **503 `drive_reconnect_required`**. Admins see "Reconnect Google" in the lesson panel and the Drive dialog.
- **Scopes unchanged** (`drive.file` in picker mode). A `drive.file` token can only read files that admin picked in the app.
- **Input validation.** File ids `^[A-Za-z0-9_-]{10,128}$`; only `/drive/<id>` is routed; Drive's metadata must say
  `video/*` and not trashed; `Range` is parsed strictly (multi-range and garbage ignored, past-the-end = 416); one response
  is capped at 2 GiB; SSRF is not possible (the upstream host is a constant and only the validated id is interpolated).
- **CORS** is reflected only for `ALLOWED_ORIGINS` (a plain `<video src>` needs none). `Referrer-Policy: no-referrer`,
  `nosniff`, `Cross-Origin-Resource-Policy: cross-origin`. Responses to members are `Cache-Control: private` (the URL holds
  a token); the shared block cache is keyed **without** the token.
- **Rate limit** per member+file per isolate (`RATE_LIMIT_PER_MIN`, default 240) — approximate by nature (isolates are many);
  it stops a leaked token being used as a bulk downloader, it is not a precise quota.
- **No tokens in logs.** `observability.logs.invocation_logs = false` (those record the URL, which carries `?token=`);
  our own `console.log` lines carry counters only.
- **Honest limit:** this is not DRM. A signed-in member can still save the bytes (same as any progressive MP4).

## Caching

- **Block = 4 MiB**, aligned. Any client Range is mapped to the blocks that cover it; each block is fetched from Drive with
  a Range request and sliced back to the exact bytes asked for (correct `206` / `Content-Range`).
- **Key** = `fileId / version / blockSize / index`; `version` = Drive `md5Checksum` (else `modifiedTime-version`), so
  editing or replacing the file changes every key (stale bytes are never served). Metadata (size, mime, version) is cached
  5 min in memory and the Cache API; when Drive is unhappy a **stale** copy of it is still used, so already-cached blocks
  keep playing through a Drive outage or throttle.
- **TTL** = `BLOCK_TTL_SECONDS` (default 7 days, `immutable`); the Cache API may evict sooner (LRU).
- **Single-flight:** concurrent requests for the same block inside one isolate share ONE Drive request; across isolates in a
  colo the Cache API makes the later ones hits. (Cloudflare gives no per-colo lock without a Durable Object, so a burst at
  class start can cost a handful of duplicate fetches per block in a colo — bounded by the number of isolates, not by the
  number of viewers.)
- **Streaming:** a response is streamed block by block with a read-ahead of one, so memory per request is two blocks
  however long the range is, and a client that goes away stops the fetching (an in-flight block still finishes into the cache).
  The first block is fetched **before** headers are sent, so Drive trouble is a real `503 + Retry-After`, not a broken 206.
  `Range: bytes=N-` is answered to the end of the file on purpose: a short 206 makes ExoPlayer/AVPlayer think the video ended.
- **Drive errors:** 401 → refresh token once; 429 / rate-limit 403 / 5xx → up to 4 tries with jittered exponential backoff
  (honours `Retry-After`); `downloadQuotaExceeded` → no retry; then `503` with `Retry-After` and a machine code
  (`drive_busy`, `drive_quota`, `drive_reconnect_required`, `file_unavailable` 404, `unsupported_format` 415). Cached blocks
  are served regardless.
- **Optional R2 tier** (`R2_TIER=on`, bucket `BLOCK_BUCKET`, **default off**): write-through of every block fetched from Drive,
  read-through before Drive. Worth it when popular lessons outlive the edge cache or members are spread over many colos: Drive
  is then read about once per block *ever*. It costs R2 storage (1 GB video = 1 GB) and is effectively an automatic copy, so
  put a lifecycle rule (about 30 days) on the bucket. Off by default because the Cache API alone is enough for a single
  cohort watching in one region, and it keeps "no copy of the file" literally true.

### Expected Drive traffic

Let `B` = ceil(file size / 4 MiB), `C` = distinct Cloudflare colos serving viewers (India: typically 5-8), `I` = isolates per
colo per block burst (typically 1-3).

| Scenario (1 GB lesson, B = 256) | Drive media requests |
|---|---|
| 1 viewer, plays through | 256 |
| 5,000 viewers, one region, cache warm after the first | about B x C x I = 256 x ~6 x ~2 = **~3,000 total** |
| the same, with `R2_TIER=on` | **~256 total**, plus re-reads only after R2 expiry |
| 5,000 viewers, no cache (what Drive embed / direct would cost) | up to 1.3 million |
| Metadata calls | at most one per file per colo per 5 min |
| Access-token calls | one per isolate per ~50 min |

These are estimates from the design, not measurements.

## Format rules (Drive does not transcode)

Only what a browser / expo-video decodes from a plain progressive URL works. Drive reports the container, not the codec:

| Container | Result |
|---|---|
| MP4 / M4V / WebM | allowed (must be H.264+AAC, or VP9/Opus, with the `moov` atom at the front for a fast start) |
| MOV | allowed with a warning (iPhone HEVC often fails in browsers) |
| MKV / AVI / WMV / FLV / other | **blocked** — "Import a copy to R2" (which could transcode in future) |
| > 10 Mbps or > 1440p | allowed with a warning (mobile data will buffer) |

The check runs in the dialog (width x height, duration, size shown) and again server-side in `register_stream`.
The dialog cannot see the codec, so use **Check stream** + **Preview** in the lesson panel before publishing.

## Deploy (in this order; nothing has been done)

1. **Database:** review and apply `backend/supabase/migrations/0288_drive_stream.sql`
   (`node backend/scripts/apply-sql.mjs ...`, see the apply-migrations notes). Idempotent. Adds `drive_stream` to the
   `lessons.video_provider` check and creates `drive_stream_files`.
2. **Secrets on the Supabase functions:**
   - `DRIVE_JWT_SECRET` — new, at least 32 random chars (`openssl rand -base64 48`). **A different value from `MEDIA_JWT_SECRET`.**
   - `DRIVE_PROXY_SECRET` — NEW dedicated secret (not the general INTERNAL_FUNCTION_SECRET): set the same random value on the Supabase functions and on the Worker.
   - optional `DRIVE_PROXY_BASE_URL` (default `https://drive.uniklife.dev`), `DRIVE_STREAM_TTL_SECONDS` (default 7200).
3. **Deploy the edge functions** `google-drive` and `lesson-stream` (both changed).
4. **Worker** (`cd backend/drive-proxy`):
   - `npm install`
   - edit `wrangler.jsonc`: `SUPABASE_URL` (the placeholder must be replaced), the `routes` domain, `ALLOWED_ORIGINS`.
   - `npx wrangler secret put JWT_SECRET` (= `DRIVE_JWT_SECRET`) and `npx wrangler secret put DRIVE_PROXY_SECRET`.
   - optional: create the R2 bucket, uncomment `r2_buckets`, add a 30-day lifecycle rule, set `R2_TIER` to `on`;
     uncomment `analytics_engine_datasets` for hit/miss counters.
   - `npx wrangler deploy`.
5. **DNS / domain:** `drive.uniklife.dev` as a Workers custom domain (same zone as `media.uniklife.dev`). The site CSP already
   allows it (`media-src https:`, `connect-src https://*.uniklife.dev`), so `frontend/next.config.ts` needs no change.
6. **Google Cloud:** move the OAuth consent screen out of **Testing** (otherwise the refresh token expires every 7 days and
   every streamed lesson stops with "Reconnect Google"). With only `drive.file` (a non-sensitive scope) this does not need
   Google's security review.
7. **Release the apps** (mobile `driveStream` flag + provider type). Older app builds don't know `drive_stream` and cannot
   play these lessons — ship the app before switching real lessons.

## Testing

```bash
cd frontend && npx vitest run src/lib/drive-proxy.test.ts            # ranges, blocks, keys, token, format rules
cd backend/drive-proxy && npm install && npm test                    # Worker end to end with fake Drive/cache
```

After deploying, with a token from the lesson (copy the `url` from the browser's network tab, or call `lesson-stream`):

```bash
URL='https://drive.uniklife.dev/drive/<fileId>?token=<jwt>'
curl -sI  "$URL"                                   # 200, Content-Length = file size, Accept-Ranges: bytes
curl -s -D- -o /dev/null -H 'Range: bytes=0-1023' "$URL"      # 206, Content-Range: bytes 0-1023/<size>, X-Cache: MISS
curl -s -D- -o /dev/null -H 'Range: bytes=0-1023' "$URL"      # again: X-Cache: HIT
curl -s -D- -o /dev/null -H 'Range: bytes=900000000-' "$URL" | head   # large seek: 206 from the middle
curl -s -o /dev/null -w '%{http_code}\n' "https://drive.uniklife.dev/drive/<fileId>"       # 401 (no token)
curl -s -o /dev/null -w '%{http_code}\n' "https://drive.uniklife.dev/drive/<otherId>?token=<jwt>"  # 403 wrong_file
```

In the lesson editor: **Check stream** (mints a token and reads one byte through the Worker; shows the cache header) and
**Preview** (plays it the way members will).

## Quotas, Google policy and honest risks

- **Drive is not a CDN.** Google applies per-file download limits and per-user request limits; "too many users have viewed
  or downloaded this file" and `downloadQuotaExceeded` are real. The cache removes most traffic *after* the first viewers; a
  cold start (new lesson released to everyone at once, cache evicted, first colo hit) still reads from Drive. Nothing in
  this design can raise Google's limits.
- **Google may flag or throttle heavy streaming of one account's file.** Drive's terms are about personal/business storage,
  not media delivery. A very popular lesson served through a single account is the pattern most likely to draw throttling,
  an abuse warning, or file suspension. Mitigation: use **Import a copy to R2** for the largest / most-watched lessons.
- **One point of failure:** the admin's Google connection. Revoked, password change, 7-day Testing expiry, consent screen
  changes, or the admin leaving all stop playback of every lesson owned by that connection (cached blocks keep playing
  until they expire or evict). The lesson panel and Drive dialog show "Reconnect Google"; members see "temporarily unavailable".
- A lesson is tied to the **admin who picked the file**. If that admin is deleted, their connection row cascades away and
  their lessons stop. Re-pick the videos with a long-lived owner account.
- If an admin **deletes or replaces** the Drive file, members get 404 `file_unavailable` once the 5-minute metadata
  cache lapses (cached blocks of the old version stay until they expire). With R2 tier on, the copy lives on until its lifecycle expiry.
- Seeking to a never-played place is a cold read (one 4 MiB block): expect a second or so on first access.
- `Cache API` entries are per data centre and can be evicted at any time; hit ratios are not guaranteed.
- A Worker response is throttled to the client's speed; memory is bounded (two blocks per request) but a Worker isolate is
  limited to 128 MB, so extreme concurrency on one isolate can recycle it (requests then fail and the player retries).

## What is not verified (needs real Google / Cloudflare)

- Real Drive behaviour: `Range` on `alt=media` for files owned by picker-mode accounts, `acknowledgeAbuse`, actual error
  `reason` strings, quotas, throttling thresholds, `md5Checksum` presence for every video type, `drive.file` access to a picked file
  from the server-side token (this is the central assumption — test with one real file first).
- Real Cloudflare behaviour: Cache API semantics on the custom domain, eviction, `observability.logs.invocation_logs`
  key name in the installed Wrangler version, Analytics Engine binding, R2 tier at scale, isolate memory under load.
- End-to-end playback in real browsers (Chrome/Safari/Firefox), Android ExoPlayer and iOS AVPlayer with a real MP4 (seek,
  resume, pause for minutes, token swap after pause, Wi-Fi/4G hand-over).
- The two edge functions were syntax-checked only (no Deno here); the SQL was never run.
- Hit ratio and the traffic estimates above are design estimates, not measurements.
