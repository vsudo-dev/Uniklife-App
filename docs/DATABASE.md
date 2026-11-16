# Uniklife V3 — Database Architecture

The database is the foundation of the Business Operating System. **Build once, scale forever.**
This maps the V3 Database Architecture spec to the running implementation.

- Schema → [`../supabase/migrations/0001_init.sql`](../supabase/migrations/0001_init.sql)
- Security/RLS/Storage/Realtime → [`../supabase/migrations/0002_security.sql`](../supabase/migrations/0002_security.sql)
- Architecture upgrades (this doc) → [`../supabase/migrations/0003_architecture.sql`](../supabase/migrations/0003_architecture.sql)
- Full backend plan → [`./BACKEND.md`](./BACKEND.md)

---

## 1. Datastores

| Store | Role | Status |
|---|---|---|
| **PostgreSQL 17** (Supabase) | Primary OLTP — every entity | ✅ schema written |
| **pgvector** | Embeddings, AI/semantic search, recommendations | ✅ `ai_memory` (hnsw, 1536-dim) |
| **Redis** | Cache, queue, presence, sessions, rate limits, trending, leaderboards, AI context | ▢ Phase 2 |
| **Meilisearch** | Typo-tolerant full-text search (< 100 ms) | ▢ Phase 2 (pg_trgm covers MVP) |
| **Cloudflare R2** | Media storage + CDN, signed URLs, lifecycle | ▢ Phase 2 (Supabase Storage for MVP) |
| **ClickHouse** | Analytics warehouse | ▢ Future |

**Philosophy:** normalize where required, denormalize where performance matters (counts on `posts`),
cache aggressively (Redis), search separately (Meilisearch), analytics separately (partitioned
`analytics_events` → ClickHouse). Never overload Postgres.

Path: `CloudNativePG` / enterprise cluster is the post-Supabase step; the schema is portable Postgres.

---

## 2. IDs & common columns

- **UUID v7** (time-sortable) via `app_uuid()` — uses `pg_uuidv7` when enabled, falls back to v4 so
  migrations never fail. New tables default to it; existing v4 rows are untouched.
- **Every core record carries** (added in `0003`): `id`, `created_at`, `updated_at`, `deleted_at`
  (soft delete), `status`/`visibility` (where applicable), `metadata jsonb`, `version` (optimistic
  locking), `created_by`, `updated_by`, `organization_id`.

---

## 3. Multi-tenancy & RLS

- `organizations` + `organization_members` (`org_role`: owner→guest) scope data per business/org.
- **Row-Level Security is ON for every table** (`0002` enables it in a loop; `0003` adds policies for
  the new tables). Policies are organization-, business-, role- and user-based. The Data API only ever
  returns rows the caller may see; **Edge Functions use the service-role key to bypass RLS** for
  system writes (events, notifications, analytics).
- Soft delete: a `where deleted_at is null` **partial index** on each content table keeps live queries fast.

---

## 4. Indexes

Primary/foreign keys, composite, **GIN** (jsonb `metadata`), **GIN trigram** (fuzzy search on
`profiles.name`, `businesses.name`, `products.title`, …), **partial** (live rows, unread notifications),
covering, **vector** (`ai_memory` hnsw), and **geo** (PostGIS — enabled when Marketplace "Nearby" ships).

---

## 5. Events (outbox)

Every significant write emits a **domain event** into the `events` outbox
(`post.created`, `rfq.created`, `quote.created`, …) via a `security definer` trigger. Consumers drain
it asynchronously → analytics, notifications, AI, search, CRM. `events` is on the realtime publication.

---

## 6. Partitioning

High-volume tables are partitioned so they stay fast and prunable:

| Table | Strategy |
|---|---|
| `analytics_events` | **Daily** range on `created_at` (implemented: parent + default + example partition) |
| `messages` | Monthly |
| `audit_logs`, `notifications`, `ai_runs` | Monthly |
| `orders` | Yearly |

A scheduler (`pg_cron` / `pg_partman`) pre-creates the next partition — **migrations never require downtime.**

---

## 7. Scaling, backup & DR

- **Scaling:** 10K → single DB · 100K → read replica · 1M → partitioning · 10M → multi-region · 100M → sharding.
- **Read replicas:** analytics, search, reporting.
- **Backup:** hourly WAL, daily backup, weekly snapshot, monthly archive, cross-region, **PITR**.
- **DR:** hot standby, automatic failover, backup validation, recovery drills.
- **Migrations:** SQL migrations in `backend/supabase/migrations` (CI → review → deploy → rollback). Additive &
  online — never a downtime migration.

---

## 8. Performance goals

| Operation | Target |
|---|---|
| Simple query | < 20 ms |
| Search | < 100 ms |
| Feed | < 150 ms |
| Insert | < 50 ms |
| AI retrieval | < 100 ms |

---

## 9. Security & compliance

TLS 1.3, encryption at rest, RLS, audit logs (`audit_logs`), secrets management, DB firewall / IP allow
list. Compliance targets: GDPR, DPDP, SOC 2, ISO 27001 — audit-ready.

Admins see a live view of all of this at **`/admin/database`** (Overview · Schema · Services · Ops & scaling).
