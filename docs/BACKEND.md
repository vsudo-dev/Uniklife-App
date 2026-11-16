# Uniklife V3 — Backend Plan (Supabase)

**The single place** where every deferred "Phase-2 / backend" item across all V3
specs is collected, and the plan to build it in **Supabase** (Postgres + Auth +
Storage + Realtime + Edge Functions).

- Schema → [`../supabase/migrations/0001_init.sql`](../supabase/migrations/0001_init.sql)
- Security/RLS/Storage/Realtime → [`../supabase/migrations/0002_security.sql`](../supabase/migrations/0002_security.sql)
- Run instructions → [`../supabase/README.md`](../supabase/README.md)
- Env → [`../.env.local.example`](../.env.local.example)

> Status: **schema written, not yet applied.** Grant Supabase access (see
> [§7](#7-what-i-need-from-you)) and I'll run the migrations, wire the client, and
> migrate the app off `localStorage` feature-by-feature.

---

## 1. Where we are today

The whole app is a faithful, fully-interactive **front-end** with **zero backend**.
All state lives in one dependency-free client store — `frontend/src/lib/store.ts` —
persisted to `localStorage` (`ub-store-v1`) and hydrated post-mount by
`StoreHydrator`. Seed data is in `frontend/src/lib/mock.ts`.

**This is the entire integration surface.** Every screen reads through
`useStore(selector)` and writes through exported actions (`toggleLike`,
`sendMessage`, `toggleLesson`, …). Swap the *internals* of those to hit Supabase
and the UI needs almost no change. We do it action-by-action, so the app keeps
working throughout.

```
UI components ──useStore()/ actions──►  frontend/src/lib/store.ts  ──► localStorage   (today)
                                                          └─► Supabase        (target)
```

---

## 2. Consolidated backend backlog (every deferred item)

Each item is tagged with the Supabase primitive that implements it.
`DB` Postgres+RLS · `RT` Realtime · `ST` Storage · `FN` Edge Function ·
`AUTH` Supabase Auth · `EXT` Postgres extension · `CRON` scheduled job.

### Platform / foundations
- Real **authentication** (email OTP + phone OTP for India, Google) — `AUTH`
- Real **database** replacing localStorage — `DB`
- Session, multi-device sync — `AUTH` `DB`
- PWA / offline (learning downloads, feed cache) — client + `ST`
- i18n (English + Telugu + more) — client + `DB` (localised content columns)

### Profiles & Trust
- Persisted profile edits, avatar/cover upload — `DB` `ST`
- **Verification pipeline**: GSTIN / MSME / KYC / ISO checks — `FN` (`verify-gst`) → `verifications` `DB`
- **Trust-score engine** (recompute on reviews, verifications, response time) — `FN`/`CRON` `DB`
- Reports & moderation actions, audit logs — `DB` (`reports`, `audit_logs`)

### Feed & Posts
- Persisted posts, reactions, comments, **threaded replies**, saves, shares — `DB`
- Poll voting integrity (one vote/user) — `DB` (`poll_votes` PK)
- **Media upload** (images/video/docs) — `ST` (`post-media`)
- Post **analytics**, **drafts & scheduling** — `DB` `CRON`
- Ranking / "For You" feed — `FN`/SQL (engagement + recency)

### Marketplace
- Persisted products, RFQs, **quotes/orders** lifecycle — `DB` (`quotes`, `rfqs`)
- **Lead Center / CRM** (leads from enquiries, RFQ responses) — `DB` `FN`
- **Payments & logistics** (Razorpay, shipping) — `FN` (webhooks) `DB`
- **Image / voice search**, saved searches, recently-viewed — `FN` + `EXT` (pg_trgm/pgvector)
- Services / Offers / **Nearby map** — `DB` + `EXT` postgis

### Messaging
- **Realtime** delivery + unread counts + presence — `RT` `DB`
- Rich business messages persisted (quote/invoice/meeting/product/card/location/ai) — `DB` (`messages.body jsonb`)
- Voice-note transcription — `FN` (STT) `ST`
- Video calls, **E2E encryption** — external (LiveKit) + client crypto
- Create CRM lead from a chat — `FN` `DB`

### Media
- Real **upload / drag-drop**, image compression, thumbnails — `ST` `FN`
- **OCR** (visiting cards, invoices) — `FN`
- PDF / flipbook viewer, **video streaming** (HLS) — `ST` + external transcode

### Search & Discovery
- Real search index across all entities — `EXT` pg_trgm + tsvector (indexes in `0001`)
- Natural-language **intent parsing** — `FN` (AI) → structured filters
- Voice search backend (STT) — `FN`
- Trending / recent (persisted) — `DB` (`recent_searches`)

### Notifications
- Real **push / email / SMS / WhatsApp** channels — `FN` (`send-notification`) + providers
- Delivery from events (new quote, connection, payment) — `DB` triggers → `FN`
- Quiet hours, per-channel prefs, cross-device — `DB` (`notification_prefs`, `devices`) `CRON`
- Daily **AI business brief** digest — `CRON` `FN`

### AI Operating System
- **Multi-LLM gateway** (Claude) with streaming — `FN` (`ai-gateway`)
- Persisted **AI chats / threads** — `DB` (`ai_threads`, `ai_messages`)
- **AI memory** across sessions (retrieval) — `DB` + `EXT` pgvector (`ai_memory`)
- Real **agents / automations** (sales, marketing, research, growth) — `FN` `DB` `CRON`

### Communities
- Realtime **chat channels** + **voice rooms** — `RT` (`community_messages`) + external (voice)
- Threaded **discussion** pages, solved/pinned — `DB`
- **Join-approval** flow, invites, roles — `DB` (`community_members.role`)
- **Paid membership** payments — `FN` `DB`
- Moderation queue, spam/AI moderation, audit logs — `FN` `DB`
- Community-scoped feed / marketplace (currently global mock) — `DB` (scope by `community_id`)

### Learning & Mentorship
- Persisted enrolments + **per-lesson progress** — `DB` (`enrollments`, `lesson_progress`)
- **Video streaming** (adaptive/PiP), offline downloads — `ST` + external transcode
- **Quiz / assessment engine**, AI assignment review — `FN` `DB`
- **Mentor** calendar, video calls, **payments** — `DB` `FN` + external (calendar/video)
- **Certificates** issuance + public verification (QR) — `DB` (`certificates.verify_code`) `ST`
- Persisted **notes**, gamification (XP/streaks/leaderboard) — `DB` (`course_notes`, `xp_ledger`, `streaks`)

---

## 3. Supabase architecture

| Layer | Use |
|---|---|
| **Auth** | Email OTP, **Phone OTP** (India-first), Google. `handle_new_user` trigger seeds `profiles` + `notification_prefs`. |
| **Postgres** | ~55 tables in `0001_init.sql`, enums mirroring the TS unions, denormalised counts kept by triggers. |
| **RLS** | On for every table (`0002`). Browser sees only what a policy allows. Owner-writes; public-read content. |
| **Storage** | Buckets: `avatars`, `covers`, `post-media`, `product-media`, `community`, `certificates` (public) · `course-content`, `resources` (signed URLs). |
| **Realtime** | `messages`, `conversations`, `notifications`, `community_messages`, `discussions`, `reactions`, `comments`. Presence for "online now". |
| **Edge Functions** | `ai-gateway` (Claude, streaming) · `verify-gst` · `send-notification` (push/email/SMS/WhatsApp) · `payments-webhook` (Razorpay) · `ocr` · `transcribe`. Service-role key → bypass RLS. |
| **Extensions** | `pgcrypto`, `pg_trgm` (search), `vector`/pgvector (AI memory), `postgis` (nearby — when it ships), `pg_cron` (digests/reminders/streaks). |
| **Scheduled (pg_cron)** | Daily AI brief · lesson/assignment/live reminders · streak reset · trust-score recompute · RFQ close. |

Enums, table shapes and the counts-trigger are already written — read the two SQL
files for the exact DDL.

---

## 4. Front-end integration (paste-ready)

After `0001`+`0002` are applied and `.env.local` is filled:

```bash
npm install @supabase/supabase-js @supabase/ssr
```

**`frontend/src/lib/supabase/client.ts`** (browser)
```ts
"use client";
import { createBrowserClient } from "@supabase/ssr";

export const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
);
```

**`frontend/src/lib/supabase/server.ts`** (Server Components / Route Handlers)
```ts
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (all) => all.forEach(({ name, value, options }) => store.set(name, value, options)),
      },
    },
  );
}
```

### The migration pattern — swap store internals, keep the API

The store's public surface stays identical; only the body of each action changes.
Reactions today:

```ts
// today — frontend/src/lib/store.ts
export function toggleLike(id: string) {
  updatePost(id, (p) => ({ ...p, liked: !p.liked /* … */ }));   // localStorage
}
```

becomes an optimistic write-through:

```ts
export function toggleLike(id: string) {
  const liked = !getState().posts.find((p) => p.id === id)?.liked;
  updatePost(id, (p) => ({ ...p, liked }));                     // optimistic UI (unchanged)
  supabase.from("reactions")                                    // durable write
    .upsert({ post_id: id, user_id: uid, reaction: "like" }, { onConflict: "post_id,user_id" })
    .then(({ error }) => error && updatePost(id, (p) => ({ ...p, liked: !liked }))); // rollback
}
```

Realtime replaces the fake auto-reply in messaging:

```ts
supabase.channel("dm")
  .on("postgres_changes",
      { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${cid}` },
      ({ new: m }) => pushIncoming(m))
  .subscribe();
```

**Hydration:** `StoreHydrator` becomes: `getSession()` → parallel `select` the
user's slices (profile, connections, conversations, notifications, enrolments,
progress) → `set()` into the store → open realtime channels. Anonymous visitors
still get the seed mock, so the marketing surface renders with no session.

---

## 5. Rollout order

1. **Auth + profiles** — login, `profiles`, avatar upload, profile edits persist.
2. **Social + feed** — connections, posts/reactions/comments/saves, media upload.
3. **Messaging (Realtime)** — conversations, messages, unread, presence. Retire the mock auto-reply.
4. **Marketplace** — businesses, products, RFQs, quotes; enquiries → **leads**.
5. **Learning** — enrolments, `lesson_progress`, notes, certificates, mentor booking.
6. **Communities** — membership, channels (Realtime), discussions, join-approval.
7. **Notifications** — event triggers → `send-notification`; prefs & quiet hours.
8. **AI OS** — `ai-gateway` (streaming), threads, pgvector memory, agents.
9. **Payments, verification, media pipeline, search** — `verify-gst`, Razorpay webhooks, OCR/transcode, NL search.

Each phase is independently shippable; unmigrated features keep running on the store.

---

## 6. Guardrails

- **Never expose the service-role key to the browser** — Edge Functions / server only.
- RLS is the security boundary; every table has policies in `0002`. New tables must ship with policies.
- Keep SQL enums in sync with the `frontend/src/lib/mock.ts` unions.
- Money as `numeric`, never float. Store amounts in INR; format in the UI.
- India-first: phone OTP, GSTIN, WhatsApp, Razorpay.

---

## 7. What I need from you

To apply this and start wiring, any one of:
- A **Supabase project** — send `NEXT_PUBLIC_SUPABASE_URL` + anon key, and set
  `SUPABASE_SERVICE_ROLE_KEY` locally (Project → Settings → API); **or**
- Add the **Supabase MCP connector** / a project access token so I can run
  migrations and manage the project directly; **or**
- Tell me to proceed **local-first** with the Supabase CLI (`supabase start`) and
  I'll validate the migrations against a local instance, then you point them at a
  hosted project later.

Once connected, first actions: apply `0001`+`0002`, enable Email/Phone OTP,
create the client files above, and migrate **Auth + profiles** end-to-end as the
first vertical slice.
