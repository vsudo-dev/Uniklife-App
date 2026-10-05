# Cloudflare + Supabase — what goes where, what it costs, how to make Uniklife faster

> **Decision pack, 2026-10-05.** Nothing here is implemented. Builds on
> [CLOUDFLARE_RELEASES_RESEARCH_2026-10.md](CLOUDFLARE_RELEASES_RESEARCH_2026-10.md) (full release list,
> 1 Sep – 5 Oct) and [UNIKLIFE_COMPLETE_GUIDE.md](UNIKLIFE_COMPLETE_GUIDE.md).
> Fixed rule from you: **the database stays in Supabase.** Prices were read from the live pricing pages
> on 2026-10-05 (sources at the end). Usage figures are **estimates** — we do not yet export real
> Supabase usage numbers; replace them with the dashboard's Usage page before budgeting.
> Exchange rate used: **US$1 = ₹88** (approximate; not verified for today).

---

## 0. The answer in one screen

1. **At 5,000 members the bill is small either way: about US$35–45 / month (~₹3,100–4,000) all-in.**
   Moving things to Cloudflare will **not save meaningful money** at this size. Its value is
   **speed and less load on the database**, which matters more as you grow.
2. **Keep in Supabase:** Postgres (single source of truth), Auth, RLS, Edge Functions, and **Realtime for
   chat and notifications.** Realtime is within the included quota until roughly 25k members, and
   rebuilding chat on Durable Objects would be weeks of work for ~US$0 saving.
3. **Use Cloudflare for:** (a) **edge caching of public, read-heavy data** (directory, businesses,
   events list, courses catalogue, public profiles/posts) — the biggest win; (b) **Workers Analytics
   Engine** for charts and usage metrics (free today) instead of writing analytics rows into Postgres;
   (c) **Queues** for slow side-work (notifications fan-out, webhooks) later; (d) **Image resizing** via the
   existing R2 + a transform step.
4. **Don't adopt (now):** Hyperdrive (only useful if Workers talk to Postgres directly — ours use the
   Supabase REST API), D1 (would split the database), Durable Objects for chat, KV Instant (private beta).
5. **Do first (quick wins, 1–3 days each):** cache public pages/APIs at the edge; trim the client
   "hydrate everything" load in `live.ts`; consolidate realtime channels; add a Supabase compute
   upgrade only if the DB CPU graph says so.

| Members | Supabase-only (US$/mo) | Hybrid (US$/mo) | Hybrid in ₹ | Cheaper |
|---|---|---|---|---|
| 5,000 | ~40 | ~42 | ~₹3,700 | Same (±$5) — choose hybrid for speed |
| 10,000 | ~60 | ~52 | ~₹4,600 | Hybrid, slightly |
| 25,000 | ~165 | ~110 | ~₹9,700 | Hybrid, clearly (saves egress + a compute size) |

"Supabase-only" already includes the Cloudflare Workers plan that hosts the website today (US$5).

---

## 1. What the repo shows today (the load we're sizing)

| Area | What exists | Load implication |
|---|---|---|
| Web hosting | Next.js on Workers via OpenNext; `frontend/wrangler.jsonc` has **no KV/R2/D1 bindings**; `open-next.config.ts` uses static-assets incremental cache + regional Cache API | Shell HTML is already edge-cached. **Data is not** — every visitor hits Supabase directly. |
| Client data load | `frontend/src/lib/supabase/live.ts` (1,272 lines, ~25 `.from()` reads): on start it pulls businesses, communities, courses, events, posts, profiles, notifications, comments in one `Promise.all`; `refetchNow()` re-runs on window focus/visibility | The single biggest DB and egress driver. Every tab focus = a burst of ~8–10 queries per user. Public lists are fetched per user even though they are the same for everyone. |
| Dynamic pages | `force-dynamic` on business, hashtag, post, profile detail pages, sitemap, robots, llms.txt | Each view is a Worker render + Supabase round trip (Mumbai). Crawlers/shares also hit the DB. |
| Realtime | ~17 files subscribe; channel families: `room*` (chat, the bulk), `notifications-`, `inbox-`, `community-chat-`, `community-live-`, `members-`, `rooms-unread-`, `user-settings-`, `aff-`, `admin-reports`, etc. Mostly `postgres_changes` | One socket per client, many channels on it. `postgres_changes` checks RLS per subscriber per change — this costs **DB CPU**, more than it costs money. |
| Edge functions | 21 in `backend/supabase/functions` (ai-gateway, storage, auth-otp, payments, notifications, api-gateway, …) | Low volume (thousands/day), far below 2M/month included. |
| Files / video | All uploads on R2 (no egress fees); lessons via `media-worker` encrypted HLS from R2 | Video egress is already off Supabase — good, keep it. |

---

## 2. The split — what stays, what moves

| Workload | Where | Why | Gain | Effort | Risk |
|---|---|---|---|---|---|
| Postgres, RLS, RPCs, triggers | **Supabase** | Your rule; single source of truth | — | — | — |
| Auth (OTP, sessions) | **Supabase** | Tied to RLS; works | — | — | — |
| Chat, notifications, inbox realtime | **Supabase Realtime** (keep) | Within quota (500 conns / 5M msgs) until ~25k members; RLS-aware for free | — | — | Low |
| Presence / typing / "N watching live" counters | Supabase **Broadcast/Presence** now; **Durable Objects** only if it grows | Broadcast skips the DB (no RLS check per message). DO is cheaper only at very high message rates | Lower DB CPU | S (Broadcast) / M (DO) | Low / Med |
| Public read-heavy data (directory, businesses, events list, courses catalogue, public profile/post pages, sitemap) | **Cloudflare Worker + Cache API** (KV optional) in front of Supabase | Same answer for everyone → compute once, serve from edge for 30–300 s | India users: ~150–400 ms → **~20–50 ms** for cached reads; **60–80% fewer DB reads** for these lists | M | Low (never cache anything per-user or gated) |
| Gated / per-user data | **Supabase direct** (as now) | RLS must decide | — | — | — |
| Charts, usage metrics, view counts, admin analytics | **Workers Analytics Engine** | Write-heavy, append-only; currently free; 10M points/mo included when billing starts | Removes analytics writes from Postgres; fast SQL for charts | M | Low (counts are approximate/sampled) |
| Async side-work (notification fan-out, webhooks, emails, AI jobs) | **Cloudflare Queues** (later) or keep in edge functions | Retries + smoothing spikes; 1M ops/mo included | Fewer timeouts on broadcast sends | M | Low |
| Image resizing | **Cloudflare Images transformations on R2** | Feed thumbnails at the right size; mobile data saving | 50–80% smaller images on feed | S–M | Low |
| Lesson video | **R2 + media Worker** (keep) | R2 has zero egress | — | — | — |
| Hyperdrive | **Skip** | Only pools direct Postgres connections; we use REST (PostgREST) | — | — | — |
| D1 | **Skip** | Would split the database | — | — | — |
| AI calls | AI Gateway in front of `ai-gateway` (see releases doc) | Logging/cache/limits | Small | M | Low |

---

## 3. Cost model

### Assumptions (change these and the numbers move)
| | 5k | 10k | 25k |
|---|---|---|---|
| Daily active (30%) | 1,500 | 3,000 | 7,500 |
| Monthly active (MAU) | 3,500 | 7,000 | 17,500 |
| Web/app requests per DAU per day (pages + API) | 200 | 200 | 200 |
| Peak concurrent realtime sockets (~20% of DAU) | 300 | 600 | 1,500 |
| Realtime messages / month | ~2M | ~4M | ~10M |
| Supabase egress (hydration + API) | ~135 GB | ~270 GB | ~675 GB |
| DB disk | <8 GB | ~10 GB | ~20 GB |
| Video / files | R2 (not counted against Supabase) | same | same |

Egress estimate: ~300 KB per full hydration × ~10 per DAU per day. That is the number to verify first.

### Monthly cost (US$)
| Line | 5k Supabase-only | 5k Hybrid | 10k S-only | 10k Hybrid | 25k S-only | 25k Hybrid |
|---|---|---|---|---|---|---|
| Supabase Pro base | 25 | 25 | 25 | 25 | 25 | 25 |
| Compute (after $10 credit) | Small: 5 | Small: 5 | Medium: 50 | Small: 5 | Large: 100 | Medium: 50 |
| Egress over 250 GB @ $0.09 | 0 | 0 | 2 | 0 | 38 | 8 (cache cuts ~60%) |
| Realtime conns over 500 @ $10/1k | 0 | 0 | 1 | 1 | 10 | 10 |
| Realtime msgs over 5M @ $2.50/M | 0 | 0 | 0 | 0 | 13 | 5 (presence via Broadcast/DO) |
| Disk over 8 GB @ $0.125 | 0 | 0 | 0 | 0 | 2 | 2 |
| Workers Paid (hosts the site) | 5 | 5 | 5 | 5 | 5 | 5 |
| Workers requests over 10M @ $0.30/M | 0 | 0 | 5 | 5 | 20 | 20 |
| KV / Cache API / Analytics Engine / Queues | — | ~2 | — | ~3 | — | ~5 |
| **Total** | **~35–40** | **~37–42** | **~88** (with Medium) / ~45 (if Small holds) | **~44–52** | **~213** / ~165 | **~110** |
| **₹ @ 88** | ~₹3,300 | ~₹3,500 | ₹4,000–7,700 | ~₹4,300 | ₹14,500–18,700 | ~₹9,700 |

Reading this: the real cost lever is **compute size**. Supabase-only means the database serves every
public list to every user, so it needs a bigger instance sooner (Small→Medium is +$45, Medium→Large +$50).
Edge caching keeps it one size smaller. MAU (100k included) and edge functions (2M included) cost nothing
at any of these sizes.

### Per-workload verdict
| Workload | Cheaper at 5k | Cheaper at 25k |
|---|---|---|
| Public data caching | Cloudflare (≈free) | Cloudflare |
| Charts/analytics | Cloudflare Analytics Engine (free now) | Cloudflare |
| Chat realtime | Supabase (included) | Supabase (~$10–20) |
| Presence/typing | Supabase Broadcast (included) | Broadcast or DO (~$0–5) |
| Async jobs | Either (both included) | Queues |
| Auth, DB | Supabase (rule) | Supabase |

---

## 4. Performance plan (website and app), quick wins first

| # | Change | Where | Expected impact | Effort |
|---|---|---|---|---|
| 1 | Measure: turn on Supabase "Query Performance" review + Cloudflare observability alerts; record p50/p95 for hydration | both | Baseline to prove gains | 0.5 day |
| 2 | **Stop full re-hydration on every focus**: refetch only what changed (since-timestamp) and lengthen the debounce in `live.ts` | web + mobile | 50–70% fewer DB reads; faster tab return | 1–2 days |
| 3 | **Edge-cache public lists** (businesses, events, courses, directory, communities list) behind a Worker route with `Cache-Control: s-maxage=60, stale-while-revalidate=300`; purge on write | web, then app | ~20–50 ms reads from India edge; DB load down sharply | 2–3 days |
| 4 | Replace `force-dynamic` on public detail pages (business, post, profile, hashtag) with ISR/revalidate (60–300 s); use the new Workers Cache `invalidate()` (29 Sep) for soft purge on edit | web | Pages from edge instead of ~1 s render; crawler load off DB | 2 days |
| 5 | Resize images at the edge (feed thumbnails ≤ 640 px, WebP/AVIF) | web + app | 50–80% smaller feed payload; better LCP and mobile data | 1–2 days |
| 6 | Consolidate realtime: one channel per user for personal events, Broadcast for typing/presence, unsubscribe off-screen | app + web | Lower DB CPU; fewer reconnects on mobile | 2–3 days |
| 7 | Indexes for feed/list queries found in step 1 (order by `created_at` + filters) | DB | Faster p95 | 1 day |
| 8 | Move view counts / usage charts to Analytics Engine | web/admin | Removes write load from Postgres | 3–5 days |
| 9 | Queues for notification broadcast fan-out | backend | No partial broadcasts/timeouts | 3 days |
| 10 | Compute upgrade only when DB CPU > 70% sustained | Supabase | Headroom | minutes |

For the app specifically: cache last-known lists on device and render instantly, then refresh (stale-while-revalidate
on the phone), and ship the same edge-cached endpoints as the web.

---

## 5. Risks and open questions
- **Never cache gated or per-user responses** (courses with level/tier/batch rules, private communities). Cache key must
  not include auth; anything behind RLS stays direct.
- Cached lists can be up to the TTL old (60 s suggested). Acceptable for directory/events; not for chat.
- The compute size you run today is not recorded in the repo — check Supabase → Settings → Compute.
- Exchange rate and all usage numbers are estimates; the Supabase Usage page gives real egress/realtime figures.

## Sources (read 2026-10-05)
- Supabase pricing: https://supabase.com/pricing (Pro $25; $10 compute credit; Small $15, Medium $60, Large $110; 250 GB egress then $0.09/GB; 500 Realtime connections then $10/1k; 5M messages then $2.50/M; 2M edge invocations then $2/M; 8 GB disk then $0.125/GB; 100k MAU)
- Workers/KV/DO/Queues/Hyperdrive pricing: https://developers.cloudflare.com/workers/platform/pricing/ (Workers $5, 10M req then $0.30/M; KV 10M reads; DO 1M req + 400k GB-s; Queues 1M ops then $0.40/M; Hyperdrive queries unlimited on paid)
- Analytics Engine pricing: https://developers.cloudflare.com/analytics/analytics-engine/pricing/ (not billed yet; 10M points + 1M queries included)
- Workers Cache invalidate(): https://developers.cloudflare.com/changelog/product/workers/ (29 Sep 2026)
- **Not re-verified this pass:** Cloudflare Images, Stream, AI Gateway pricing — check before using; latency figures are typical edge-vs-Mumbai-origin estimates, not measured.
