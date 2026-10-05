# Cloudflare releases, 15 Sep – 2 Oct 2026 — what matters for Uniklife

> **Purpose:** a decision pack. Nothing here has been implemented. Every item says what it
> is, what is verified, what it would cost at Uniklife's size, and a recommendation. You decide.
>
> **Researched 2026-10-02** from Cloudflare's own blog and changelog (primary), plus press and
> third-party comparisons (secondary, marked). The window is Cloudflare's **Birthday Week 2026**
> (27 Sep – 2 Oct) plus the two weeks of developer-platform changelog before it.
>
> **Read this first — reliability notes**
> - Almost everything below is **days old.** Several products are **beta** or **private beta**.
>   Nothing has production track record outside Cloudflare's own claims.
> - Numbers come from blog/changelog pages read through a summariser. Where a figure looks
>   odd (e.g. KV Instant's storage price) it is flagged — confirm on the live pricing page before budgeting.
> - Benchmarks quoted are **Cloudflare's own** unless stated.
> - Uniklife facts (members, architecture) come from [UNIKLIFE_COMPLETE_GUIDE.md](UNIKLIFE_COMPLETE_GUIDE.md)
>   and the repo as of today.

---

## 1. Uniklife's situation in one paragraph

About **4,900 members**, a Next.js web app already running on **Cloudflare Workers** (OpenNext, `observability`
already enabled), R2 for every upload, a secure-video Worker, an admin MCP Worker — and **Supabase for
everything else** (Postgres, Auth, Realtime, 17 Deno edge functions). There is **no CI and no staging
environment**; risky changes are checked in production with throwaway users. AI runs through one in-house
`ai-gateway` edge function (many vendors, personas, metering). Admin work is mostly **deterministic
rules** (level, batch, tier, validity) plus manual review. Signup is invitation-only.

That means the useful new Cloudflare things are the ones that fix **process and visibility** (previews,
observability) or are **cheap drop-ins** (AI Gateway in front of what exists). The "big data / event
streaming" launches solve problems Uniklife does not have yet.

---

## 2. Everything notable in the window, scored

Relevance: **High** = do soon · **Med** = worth a small trial · **Low/None** = skip or watch.

| Date | Release | Status | Relevance | One-line reason |
|---|---|---|---|---|
| 22 Sep | **Worker Previews** | Available | **High** | Isolated test URL per change; fixes "test in production". |
| 2 Oct | **Unified Observability** (logs, SQL, alerts, dashboards) | Mixed GA/beta | **High** | Cheap visibility across the web Worker. |
| 2 Oct | **Cloudflare Traces** | Open beta | **High/Med** | Follows a request through cache → Worker → origin. |
| 25 Sep | Release annotations + tracing APIs in Workers Metrics | Available | Med | See which deploy changed latency. |
| 1 Oct | **Workers OAuth Provider v1** | GA | **High** | Our `mcp-admin` Worker is on 0.10.3; v1 is a breaking split. |
| 30 Sep | **AI Gateway Auto Router** | Public beta (free) | **Med – cautious** | Picks a model per request; own benchmark shows lower success than the top model. |
| 2 Oct | **Web Search API** (via AI Gateway) | Beta | Low/Med | Live web grounding for Unik AI; optional. |
| 1 Oct | **AI Search GA** | GA; billing from 1 Nov | **Med** | Managed RAG; good for public/staff content, risky for gated content. |
| 1 Oct | **Clef / Clef-flash** | GA | **Med** | Typed yes/no/choice decisions; fits admin suggestions. |
| 1 Oct | **Workers KV Instant** | **Private beta** | Low/Med | Fast global config reads; tiny limits; can't rely on it yet. |
| 1 Oct | **K2** event streams | Public beta | Low | Not needed at this scale. |
| 1 Oct | **Basin** (Pipelines + Iceberg catalog + SQL) | GA | Low | Not needed until event volume is large. |
| 2 Oct | Logpush + Transformers on self-serve plans | GA | Low/Med | Log export; optional. |
| 2 Oct | KV namespace jurisdictions (EU/US/FedRAMP) | GA | Low | **No India jurisdiction.** |
| 15/21 Sep | Granular Worker roles (4 roles, per-Worker) | Available | Med | Safer teammate/CI access than full account access. |
| 2 Oct | Account Abuse Protection dashboard | Early access, **Enterprise Bot Mgmt only** | None | Not available to us. |
| 2 Oct | Streamline (video pipeline demo) | Demo/playground | None | A showcase, not an LMS product. |
| 1 Oct | Cloudflare OS (agent workspace) | Waitlist | None | Enterprise agent workspace. |
| 30 Sep | Containers snapshots / scheduling; Sandbox SDK 1.0 | Available | None now | Only for isolated compute we don't need. |
| 1 Oct | Artifacts (Git-compatible storage) | Open beta | None | Agent/Git platform use case. |
| 28 Sep | Post-quantum Web Crypto (ML-KEM, ML-DSA) | Available | None | Not a current requirement. |
| 28 Sep | `cf` unified CLI | Beta | Low | 2,900+ commands; Wrangler still works. |
| 27 Sep | Workflows via `ctx.exports`, subscribe(), batch delete | Available | Low | Could one day replace cron-driven jobs. |
| 16 Sep | Hyperdrive for Python Workers | Available | None | We don't use Python Workers or direct Postgres from Workers. |
| 30 Sep | AI Gateway machine payments (x402) | Available | None | Agent-to-agent payment. |
| 1 Oct | Emergency WAF rule (Citrix CVE) etc. | — | None | Not our stack. |
| Platform limits | Workers size 64 MiB, 1 s startup, 32 MiB WebSocket msgs | Rolled out | Low/Med | Headroom for the OpenNext bundle; no size problem recorded in the changelog. |

---

## 3. The items that matter, in detail

### 3.1 Worker Previews — **High**

**What:** `wrangler preview` (Wrangler ≥ 4.135.0) or Workers Builds creates a **stable preview URL per
branch/PR** plus an immutable URL per deployment. Each Preview has its own variables, secrets, logs, errors
and metrics; Durable Objects and Containers get separate namespaces automatically; KV/R2/D1 can be bound to
separate resources. Works on `workers.dev` or custom domains.

**Why it matters to Uniklife:** the repo has no CI and no staging; verification today is "deploy, then check
as a throwaway member." The web app is a Worker, so previews directly give a safe place to look at a change.

**Caveats (not covered by the docs I could read):**
- Cost and limits are not stated; **OpenNext/Next.js compatibility is not documented** — needs a one-branch trial.
- A preview that talks to the **production Supabase** is still production data. A preview is only safe with a
  **separate Supabase project or branch** (staging). That is the real work item and the real cost.
- Mobile cannot use Worker Previews (it is Expo; OTA channels already exist).

**Recommendation:** trial on one branch. Pair with a staging Supabase project. Low risk, high value.

### 3.2 Observability — **High**

**What (Oct 2, "8 updates"):** Logs Home (Workers + HTTP + firewall + R2 + AI Gateway logs in one place, raw
SQL or filters); **Traces** in open beta (security rules → cache → Worker → origin, OpenTelemetry export);
unified SQL API (beta); **custom alerts** (beta) with webhooks on all plans; custom dashboards; 30 days of
domain analytics on every plan; Logpush on self-serve plans.

**Pricing (effective 1 Dec 2026):**

| Plan | Included | Retention | Extra |
|---|---|---|---|
| Free | 0.5 GB/day ingestion | 7 days | — |
| Paid | 50 GB ingestion + 10 GB-month storage | up to 1 year | $0.25/GB ingested; $0.10/GB-month stored |

Logpush: 25 GB/month free to Cloudflare destinations ($0.03/GB after), 25 GB free to external ($0.10/GB after).

**Fit:** the web Worker already has `observability.enabled = true`, so the cheapest win is to start using
what is already on: alerts on error rate/latency and release annotations (Sep 25) that mark each deploy on the
metrics charts.

**Blind spot to be honest about:** the **17 Supabase edge functions run on Supabase (Deno), not Cloudflare**,
so Cloudflare Traces will not see inside them. Cloudflare sees the web Worker, R2, the media Worker, the MCP
Worker and anything routed through AI Gateway. Database latency still has to be read in Supabase.

**Recommendation:** turn on alerts + use release annotations now (free). Re-check cost after 1 Dec.

### 3.3 Workers OAuth Provider v1 — **High (small, concrete)**

Our `backend/mcp-admin` pins `@cloudflare/workers-oauth-provider` **0.10.3**. v1 (1 Oct) **splits the
authorization server from the resource server**, adds support for the **MCP 2026-07-28** spec (Client ID
Metadata Documents, issuer identification), step-up authorization, sliding refresh-token expiry, "confused
deputy" protections, and ships a migration skill. Cloudflare says most 0.x apps need **one change**:
`resourceMetadata: { resource }`.

**Why it matters:** MCP clients (Claude, ChatGPT) will move to the new spec; staying on 0.x risks the admin MCP
connection breaking or missing security fixes. It is read-only and staff-only, so risk is low and the fix is small.

**Recommendation:** upgrade `mcp-admin` in a preview, test a login, then deploy.

### 3.4 AI Gateway — Auto Router and Web Search — **Med, cautious**

**Auto Router (public beta 30 Sep, free during beta):** set the model to `cloudflare/auto`; a classifier on
Workers AI scores the request across 14 task categories and complexity/ambiguity/stakes/context-dependence,
filters models you have credentials for, and picks by `utility = expected quality − adaptive cost penalty`.
Cloudflare's headline: "up to 30% savings."

**Cloudflare's own numbers:** 86.6 % task success vs 96.6 % for the strongest model, at ~35 % of its cost
(97-task agent benchmark, 3 samples each). An [independent write-up](https://www.beri.net/article/cloudflare-ai-gateway-auto-router-how-model-routing-decides-success-rate-vs-opus-cache-switching)
notes the benchmark is small and that **switching models mid-conversation loses prompt cache and forces
reasoning to be redone**. Not supported: Responses API / WebSocket.

**For Uniklife:** Unik AI is a *conversation* with a Tenglish persona and member context — exactly where
mid-thread switching hurts. The sensible use is the **plain AI Gateway first** (logging, caching, rate
limits, provider fallback, one cost view — free with your own keys), and Auto Router only on
**single-shot, low-stakes calls** (e.g. the business-page "Ask AI" parser, content tagging), measured in shadow
before trusting it.

**Gateway market check:** per a 2026 comparison, Cloudflare, Vercel and OpenRouter all pass provider list
prices through with **zero token markup**; Cloudflare is free with your own keys (5 % only if you choose
Unified Billing), OpenRouter takes ~5.5 % on card top-ups, Vercel has no credit fee. So price is not the
differentiator — Uniklife is already on Cloudflare, so keeping the gateway there avoids a new vendor.
([comparison](https://llmgateway.io/blog/ai-gateway-fees-compared))

**Web Search API (beta):** `env.AI.websearch()` or REST; billed through AI Gateway credits at partner list
price (Exa, Ceramic, Linkup); partners honour robots.txt. Possible for Unik AI "business advisor" grounding,
but adds cost and a fresh way to produce wrong answers. **Defer.**

### 3.5 AI Search GA — **Med**

**What:** managed RAG (Workers AI + Vectorize + R2 + crawler). GA adds **visual search** (image pixels embedded),
**OCR for PDFs**, 10 MiB files (was 4), hybrid search on by default.

**Pricing from 1 Nov 2026:**

| Component | Rate | Free |
|---|---|---|
| Ingestion | $0.75 / 1M tokens (+$0.50 for image processing) | 5M tokens/month |
| Storage | $2.00 / GB-month | 10 GB |
| Semantic queries | $0.75 / 1,000 | 1,000/month |
| Full-text queries | $0.10 / 1,000 | 1,000/month |

**At Uniklife's size this is small money:** e.g. 20,000 semantic queries a month ≈ **$14**; the document set
(≈54 lessons, docs, help) fits in the free storage. Cost is not the issue.

**The issue is permissions.** AI Search filters by **folder/metadata chosen at index time** (the supported
multi-tenant pattern is a folder per tenant, or an instance per tenant). Uniklife's visibility is **dynamic**:
level, membership tier, batch, enrolment, LMS expiry. When staff remove an enrolment, an index would keep
serving it until re-indexed. So: **fine for public and staff-only content** (help, FAQs, public posts,
runbooks, the changelog); **not for gated lesson content or member records** — keep that on Supabase
(`pgvector` + RLS) where access is checked per request.

### 3.6 Clef / Clef-flash — **Med** (covered in the previous answer; key facts)

GA on Workers AI as `@cf/cloudflare/clef`; returns **typed probabilities** (boolean, choice, scale), not text;
Clef-flash ≈ 39 ms median, Clef ≈ 209 ms; 64k context; images supported; weights open (Apache 2.0).
Cloudflare says it does not read/store/train on requests. **Price not published.** Fine-tuning only via
Cloudflare's forward-deployed engineers for now.

**Admin fit:** *suggest, never apply* — map messy import values to the nearest valid level/batch/district,
pre-fill bulk assignment, triage support tickets and reports. **Not** for access-granting rules, which stay
deterministic in SQL. Proposed pilot: offline accuracy test on the ~4,900 existing correct assignments before
any live use.

### 3.7 KV Instant, K2, Basin — **watch, don't adopt**

| | Key facts | Why not now |
|---|---|---|
| **KV Instant** (private beta) | Reads ~1.6 ms p99 vs ~287 ms classic; writes reach 99 % of locations in ~250 ms. **Limits:** 1 MB per namespace, 10,000 keys, 300-byte keys, **1 write/second/namespace**, no metadata. Quoted prices (reads $0.20/M; writes and storage figures look mis-scaled in the source) — verify. | Private beta. Uniklife's config (`mobile_app`, `feed_promo`, flags) is read **from Supabase by the apps**; an edge cache in front of it would cut database reads, but regular KV or Cache API can do that today without a beta. |
| **K2** (public beta) | Durable event log on R2; ordered; partitioned or pub/sub consumers; Workers binding or HTTP. **Beta limits:** 10 GB per account, 30 MB/s per stream, 7-day default retention (max ~1 month). Free in beta; later $0.04/GB produced, $0.04/GB consumed, $0.02/GB-month retained. Delivery guarantee (at-least-once?) **not stated.** | `domain_events` + a once-a-minute cron already moves Uniklife's volume. Adding a beta broker adds a failure mode and no benefit. |
| **Basin** (GA) | Pipelines (ingest up to 1 GB/s per stream), managed Iceberg catalog, serverless SQL ($2.50/TB scanned + storage). Zero egress. | Postgres RPCs handle ~5k members; several admin cards show "—" because events aren't recorded, which Basin does not fix. Revisit if you start recording lesson views/watch time at scale. |

### 3.8 Smaller items worth knowing

- **Granular Worker roles (15/21 Sep):** four roles (Metadata read-only, Content read-only, Editor, Admin),
  scoped per Worker. Useful when a second developer or CI gets access — no full-account keys.
- **Logpush self-serve:** export WAF/HTTP logs to storage you control. Optional audit/compliance aid.
- **Workers platform limits raised** (64 MiB bundle, 1 s startup). No size problem is recorded for the web
  Worker; this is headroom only. Note the web Worker's `compatibility_date` is **2025-09-23** — a year old;
  bumping it is a separate, testable change.
- **Network performance claim:** Cloudflare says it is fastest in **74 % of the top 1,000 networks**
  (up from 60 % in April). It is a global figure — no India-specific number was found. Don't treat it as an
  India latency guarantee; measure from Hyderabad/Vijayawada if it matters.

---

## 4. Market and compliance context

1. **AI gateway pricing has converged.** Cloudflare, Vercel and OpenRouter all advertise zero token markup;
   differences are platform fees (OpenRouter ~5.5 % card credit fee). The choice is about integration, not price.
   Source: [llmgateway.io comparison](https://llmgateway.io/blog/ai-gateway-fees-compared) *(third-party)*.
2. **Cloudflare is pulling data/AI/agents into the platform** (Basin, K2, AI Search, Clef, Cloudflare OS):
   strategic direction is "one platform for agents + data." Real, but most of it targets companies with large
   data or agent fleets. Uniklife benefits most from the **boring** parts (previews, observability, gateway).
3. **Workers Paid is $5/month** (10M requests + 30M CPU-ms included; $0.30/M requests and $0.02/M CPU-ms
   beyond) — K2 beta access requires it. At ~5k members the web Worker is well inside the included amount
   (assumption: confirm against your Workers analytics). ([pricing](https://developers.cloudflare.com/workers/platform/pricing/))
4. **India — DPDP Act.** Per legal commentary, the substantive cross-border-transfer provisions are not yet
   operational (expected around **May 2027**); India uses a *negative list* (transfers allowed unless a country
   is restricted; none notified as of mid-2026). Transfers to processors need a **valid contract**, and privacy
   notices should disclose AI processing. For Uniklife this means: sending member data to Workers AI / AI
   Search / any model vendor is a **disclosure and contract** matter — keep prompts to minimal fields, and
   update the Privacy Policy if member data starts flowing to new processors. Cloudflare's KV jurisdictions
   cover EU/US/FedRAMP only (no India). *(Not legal advice; confirm with counsel.)* Sources:
   [Medianama](https://www.medianama.com/2025/11/223-dpdp-rules-cross-border-data-transfers/),
   [Legal500](https://www.legal500.com/intelligence/india/privacy/cross-border-data-transfers-under-indias-dpdp-act-rules-restrictions-and-compliance-roadmap-for-2027).
5. **Maturity risk.** Everything announced 1–2 Oct has no field history. Betas can change pricing, limits or
   shape. A good rule: adopt GA items that fix a current pain; trial betas only behind a feature flag and a
   one-line rollback.

---

## 5. Recommended shortlist (for your decision)

| # | Action | Effort | Cost | Risk | Why |
|---|---|---|---|---|---|
| 1 | **Worker Previews trial + staging Supabase** | S–M | small (staging DB) | Low | Ends testing in production |
| 2 | **Use observability that's already on:** alerts, release annotations; review after 1 Dec pricing | S | $0 | None | Visibility |
| 3 | **Upgrade `mcp-admin` to OAuth Provider v1** (in a preview first) | S | $0 | Low | Avoid MCP-spec breakage |
| 4 | **Put AI Gateway in front of existing `ai-gateway` function** (logging, cache, limits, fallback); Auto Router only in shadow on low-stakes calls | M | $0 with own keys | Low–Med | One cost view; the other items later |
| 5 | **Clef pilot: "suggest, don't apply"** for imports/bulk assign, offline accuracy test first | M | small (price TBD) | Low (human approves) | Admin time saved |
| 6 | **AI Search for public + staff docs only** (help, FAQs, runbooks); never gated content | M | ~free tier | Low | Staff/member self-serve |
| — | KV Instant, K2, Basin | — | — | — | **Defer;** revisit at ~10k+ active users or when beta ends |
| — | Account Abuse dashboard, Cloudflare OS, Streamline, Artifacts, Containers, Sandbox | — | — | — | Not applicable |

### Open questions for you
1. Approve #1–#3 (process and safety) first?
2. Is a **staging Supabase project** acceptable (extra cost and a migration-sync routine)?
3. For AI: should the first step be **gateway only** (#4 without Auto Router)?
4. For Clef/AI Search: are you comfortable sending **minimal member fields** to Cloudflare under the DPDP
   disclosure point above? If not, we keep both on public/staff content only.

---

## 6. Sources

Primary (Cloudflare):
[blog index](https://blog.cloudflare.com/) ·
[changelog](https://developers.cloudflare.com/changelog/) ·
[Workers changelog](https://developers.cloudflare.com/changelog/product/workers/) ·
[Clef](https://blog.cloudflare.com/clef-decision-models/) ·
[K2](https://blog.cloudflare.com/cloudflare-k2-streams/) ·
[Basin](https://blog.cloudflare.com/cloudflare-basin/) ·
[AI Search GA](https://blog.cloudflare.com/ai-search-ga/) ·
[KV Instant](https://blog.cloudflare.com/workers-kv-instant/) ·
[Observability (8 updates)](https://blog.cloudflare.com/one-observability-platform/) ·
[Enterprise features for all](https://blog.cloudflare.com/enterprise-for-all-update/) ·
[Auto Router](https://blog.cloudflare.com/auto-router/) ·
[Web Search API](https://blog.cloudflare.com/introducing-web-search-api/) ·
[Account abuse dashboard](https://blog.cloudflare.com/account-abuse-protection-dashboard/) ·
[Worker Previews](https://developers.cloudflare.com/changelog/post/2026-09-22-worker-previews/) ·
[OAuth Provider v1](https://developers.cloudflare.com/changelog/post/2026-10-01-workers-oauth-provider-1x/) ·
[Streamline](https://blog.cloudflare.com/streamline/) ·
[Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/).

Secondary: [Techzine on Basin](https://www.techzine.eu/news/devops/144699/cloudflare-basin-brings-serverless-data-analysis-to-developers/) ·
[Auto Router critique](https://www.beri.net/article/cloudflare-ai-gateway-auto-router-how-model-routing-decides-success-rate-vs-opus-cache-switching) ·
[AI gateway fee comparison](https://llmgateway.io/blog/ai-gateway-fees-compared) ·
DPDP commentary linked in §4.

---

## Update 2026-10-05 — complete list, 1 Sep – 5 Oct 2026

Extends the window to the whole period (adds 1–14 Sep and 2–5 Oct). This is the **one complete table**;
§2 above remains as the original 15 Sep – 2 Oct view. Sources: [Cloudflare changelog](https://developers.cloudflare.com/changelog/),
[Workers changelog](https://developers.cloudflare.com/changelog/product/workers/),
[Product News blog](https://blog.cloudflare.com/tag/product-news/) (read 2026-10-05). Non-developer
products (Zero Trust, enterprise-only) are listed briefly. Cost and architecture follow-up:
[CLOUDFLARE_SUPABASE_ARCHITECTURE_COST_2026-10.md](CLOUDFLARE_SUPABASE_ARCHITECTURE_COST_2026-10.md).

| Date | Release | Relevance | Concrete Uniklife use | Cost note |
|---|---|---|---|---|
| 2 Sep | Python Workers: WSGI/ASGI (Django, Flask) | None | We use JS/TS Workers | — |
| 3 Sep | Managed Defense + OpenAI Daybreak vulnerability discovery | Low | Enterprise-oriented WAF add-on | Paid/enterprise |
| 4 Sep | Workers up to 64 MiB uncompressed (all plans) | Med | Headroom for the OpenNext bundle as the app grows | $0 |
| 4 Sep | Email Routing rules via Wrangler | Low | Only if we route support@ mail into a Worker | $0 |
| 4 Sep | Self-serve CDN upload limits (Enterprise) | None | Not on Enterprise | — |
| 8 Sep | Python 3.14 default; Miniflare v5 (prep for `cf` CLI) | Low | Local dev tooling; nothing to do | $0 |
| 10 Sep | Workflows keep finished instances 7 days by default | Low | Only if we adopt Workflows | Lower storage |
| 15 Sep | Search-yes / AI-training-no controls ("Accountable" designation) | **Med** | Keep uniklife.com in Google/Bing while blocking AI training on member content | $0 |
| 15 Sep | Workflow `.subscribe()` event streaming | Low | Future job status UI | $0 |
| 15/21 Sep | Granular Worker roles (per-Worker) | Med | Give a contractor/CI access to one Worker only | $0 |
| 16 Sep | Hyperdrive for Python Workers | None | We use Supabase REST, not direct Postgres | — |
| 17 Sep | Delete Workflow instances; RPC spans in traces | Low | Tracing across web → media Worker | $0 |
| 22 Sep | **Worker Previews** | **High** | Test-per-change URL; ends testing in production | Included |
| 22 Sep | Workers Builds supports Cursor Origin | None | Not our Git host | — |
| 24/27 Sep | Workflows via `exports` / `ctx.exports` | Low | Simpler config if we use Workflows | $0 |
| 25 Sep | Release markers on Workers Metrics; tracing span APIs | Med | See which deploy changed latency/errors | $0 |
| 28 Sep | `cf` unified CLI (beta) | Low | Wrangler still fine | $0 |
| 28 Sep | Post-quantum Web Crypto (ML-KEM/ML-DSA) | None | Not required | $0 |
| 28 Sep | EmDash 1.0 CMS (Astro) | None | We have our own CMS/admin | — |
| 29 Sep | **Workers Cache `invalidate()`** (soft purge: mark stale, revalidate) | **High** | Purge cached public lists/pages when a business/event is edited without a cold miss — key to the edge-caching plan | $0 |
| 29 Sep | Threat Signals (free threat intel → WAF) | Low/Med | Free WAF context for the site | $0 |
| 30 Sep | Containers snapshots/scheduling; Sandbox SDK 1.0 | None | No isolated compute need | — |
| 30 Sep | AI Gateway Auto Router; x402 payments | Med / None | See §3.4 | Free beta |
| 1 Oct | **Durable Objects: pending I/O prevents eviction** | Low/Med | Makes DO-based presence/counters more reliable if ever used | $0 |
| 1 Oct | Workers OAuth Provider v1 | **High** | Upgrade `mcp-admin` | $0 |
| 1 Oct | AI Search GA; Clef; KV Instant (private beta); K2; Basin GA; Artifacts | see §2 | see §3 | see §3 |
| 1 Oct | Rules: `coalesce()`, dynamic comparisons | Low | Cleaner WAF/redirect rules | $0 |
| 1 Oct | API-token provisioning role | Low | Delegate token creation safely | $0 |
| 2 Oct | Observability (8 updates), Traces, Logpush for all | **High** | Alerts + traces on the web Worker | Pricing changes from 1 Dec |
| 2 Oct | **Analytics: 30-day minimum retention on every plan; Custom Dashboards show Worker logs/traces** | Med | Month-over-month traffic views without a paid plan | $0 |
| 2 Oct | KV jurisdictions GA; D1 US jurisdiction | Low | No India jurisdiction; data stays in Supabase Mumbai anyway | — |
| 2 Oct | Rules `hash_in_range()` (sampling/rollouts) | Med | Roll a change (e.g. edge caching) out to 10% of visitors first | $0 |
| 2 Oct | Protected Quick Tunnels (email-gated, no account) | Low/Med | Share a local dev build with staff safely | $0 |
| 2 Oct | Access strict service-token mode | Low | Only if we put Access in front of admin tools | $0 |
| 2 Oct | Pi Durable harness for Agents SDK | None | No long-running agents | — |
| 2 Oct | Web Search API (beta); Account Abuse dashboard (Enterprise) | Low / None | See §2 | — |
| 5 Oct | Birthday Week recap post (46 announcements) | — | Summary only; nothing new beyond the above | — |

**Nothing new 3–5 Oct** beyond the recap. New "High" items versus the original doc: **Workers Cache
`invalidate()`** (enables safe edge caching) and the **search-yes/AI-training-no** setting is a free, one-click Med.
Not seen in the changelog for the window: price changes to Workers, KV, DO, Queues, R2 (verified current prices in the cost doc).
