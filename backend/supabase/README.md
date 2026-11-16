# Supabase — Uniklife V3 backend

Everything needed to stand up the backend. The full plan and the front-end
integration guide live in [`../docs/BACKEND.md`](../docs/BACKEND.md).

```
supabase/
├─ migrations/
│  ├─ 0001_init.sql            ← enums + full relational schema + indexes + triggers
│  ├─ 0002_security.sql        ← auth→profile trigger, RLS, storage buckets, realtime
│  ├─ 0003_architecture.sql    ← UUIDv7, orgs/multi-tenancy, soft delete, event outbox, partitioning
│  └─ 0004_realtime_content.sql← content tables on the realtime publication
├─ seed.sql                    ← public demo content (businesses, products, …)
├─ all.sql                     ← ALL of the above concatenated — paste once in the SQL Editor
└─ README.md
```

## Run it

**Option A — hosted project (fastest).** In the Supabase dashboard → **SQL Editor**,
paste **`all.sql`** (migrations 0001→0004 + seed, in order) and click Run. Done —
the app detects the schema on next load and switches to live data automatically.

**Option B — Supabase CLI (repeatable; needs an access token).**
```bash
# 1) Get a personal access token: https://supabase.com/dashboard/account/tokens
$env:SUPABASE_ACCESS_TOKEN = "sbp_..."          # PowerShell (or export on bash)

npm run db:link      # link to tbajavepfxxgncnfunvz (asks for the DB password once)
npm run db:push      # applies migrations 0001→0005 (0005 = demo seed)
npm run fn:deploy    # deploys ai-gateway, verify-gst, send-notification, payments-webhook

# function secrets (as each capability goes live):
npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
npx supabase secrets set RAZORPAY_WEBHOOK_SECRET=...
# local dev instead:  supabase start && supabase db reset   (requires Docker)
```
> Pick ONE apply path — `all.sql` in the SQL editor **or** `db push` — not both
> (the migrations aren't re-runnable on top of themselves; the seed is).

## Edge functions

```
supabase/functions/
├─ _shared/cors.ts        ← CORS + JSON helpers
├─ ai-gateway/            ← Claude gateway (threads persisted via service role)
├─ verify-gst/            ← GSTIN format + checksum → verifications + trust stamp
├─ send-notification/     ← in-app insert (Realtime) + push/email/SMS/WhatsApp fan-out
└─ payments-webhook/      ← Razorpay HMAC verify → domain_events + audit_logs
```
`config.toml` sets `verify_jwt = false` on these for browser/webhook callers —
lock down before production.

## After the schema is up
1. `cp .env.local.example .env.local` and fill in the keys (dashboard → Settings → API).
2. `npm install @supabase/supabase-js @supabase/ssr`
3. Add the client files from **docs/BACKEND.md → Front-end integration**.
4. Turn on Auth providers: **Email OTP** + **Phone OTP** (India) — dashboard → Authentication → Providers.

## Notes
- **RLS is on for every table.** The browser only sees rows a policy allows.
- **Edge Functions use the service-role key**, which bypasses RLS — that is how
  notifications, AI writes, GST verification and payment webhooks mutate data.
- Enums mirror the TypeScript unions in `src/lib/mock.ts`; keep them in sync.
- `postgis` (Nearby map) is commented out in `0001` — enable when that feature ships.
