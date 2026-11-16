-- ============================================================================
--  Uniklife V3 — 0003_architecture.sql
--  Architecture upgrades on top of 0001/0002: UUID v7, multi-tenancy,
--  soft-delete + audit columns, a domain-event outbox, a partitioned analytics
--  table, recommendations & system settings, plus RLS for the new tables.
--  Run AFTER 0001_init.sql and 0002_security.sql.
-- ============================================================================

-- ---------------------------------------------------------------------------
--  1. UUID v7 — time-sortable IDs when pg_uuidv7 (or PG18 uuidv7()) is present,
--     else a v4 fallback so nothing depends on an extension being installed.
--     No `create extension` here — enable pg_uuidv7 in the dashboard to upgrade.
-- ---------------------------------------------------------------------------
create or replace function app_uuid() returns uuid
language plpgsql volatile as $$
begin
  begin
    return uuid_generate_v7();          -- from pg_uuidv7 / PG18 if available
  exception when undefined_function then
    return gen_random_uuid();           -- safe fallback (v4)
  end;
end $$;

-- ---------------------------------------------------------------------------
--  2. Multi-tenancy — organizations & memberships (RBAC per org)
-- ---------------------------------------------------------------------------
create type org_role as enum ('owner', 'admin', 'manager', 'editor', 'moderator', 'member', 'guest');

create table organizations (
  id         uuid primary key default app_uuid(),
  name       text not null,
  slug       text unique not null,
  plan       text not null default 'free',
  metadata   jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table organization_members (
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id         uuid not null references profiles(id) on delete cascade,
  role            org_role not null default 'member',
  created_at      timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create trigger t_org_updated before update on organizations for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
--  3. Common columns — multi-tenant + soft delete + optimistic version + audit
--     added to the core content tables. Plus a "live rows" partial index so
--     the common `where deleted_at is null` stays fast.
-- ---------------------------------------------------------------------------
do $$
declare tbl text;
begin
  foreach tbl in array array['posts', 'businesses', 'products', 'communities', 'courses', 'rfqs', 'quotes', 'reviews', 'events'] loop
    execute format('alter table public.%I add column if not exists organization_id uuid references organizations(id) on delete set null;', tbl);
    execute format('alter table public.%I add column if not exists created_by uuid references profiles(id) on delete set null;', tbl);
    execute format('alter table public.%I add column if not exists updated_by uuid references profiles(id) on delete set null;', tbl);
    execute format('alter table public.%I add column if not exists deleted_at timestamptz;', tbl);
    execute format('alter table public.%I add column if not exists metadata jsonb not null default ''{}'';', tbl);
    execute format('alter table public.%I add column if not exists version int not null default 1;', tbl);
    execute format('create index if not exists %I on public.%I (created_at desc) where deleted_at is null;', tbl || '_live_idx', tbl);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
--  4. Domain-event outbox — every write can emit an event that consumers
--     (analytics, notifications, AI, search, CRM) drain asynchronously.
--     Named domain_events: `events` is already the calendar-events table (0001).
-- ---------------------------------------------------------------------------
create table domain_events (
  id              uuid primary key default app_uuid(),
  topic           text not null,             -- post.created, rfq.created, order.completed …
  aggregate_type  text,
  aggregate_id    text,
  actor_id        uuid references profiles(id) on delete set null,
  organization_id uuid,
  payload         jsonb not null default '{}',
  processed_at    timestamptz,               -- null until a consumer handles it
  created_at      timestamptz not null default now()
);
create index on domain_events (created_at) where processed_at is null;   -- the drain cursor

-- security definer so the emit can insert into domain_events despite its RLS
create or replace function emit_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.domain_events (topic, aggregate_type, aggregate_id, payload)
  values (tg_argv[0], tg_table_name, new.id::text, to_jsonb(new));
  return new;
end $$;

create trigger trg_post_created  after insert on posts for each row execute function emit_event('post.created');
create trigger trg_rfq_created   after insert on rfqs  for each row execute function emit_event('rfq.created');
create trigger trg_order_created after insert on quotes for each row execute function emit_event('quote.created');

-- ---------------------------------------------------------------------------
--  5. Analytics events — high-volume, partitioned by day (range on created_at).
--     A scheduler (pg_cron / pg_partman) pre-creates tomorrow's partition.
-- ---------------------------------------------------------------------------
create table analytics_events (
  id              uuid not null default app_uuid(),
  user_id         uuid,
  organization_id uuid,
  name            text not null,
  props           jsonb not null default '{}',
  created_at      timestamptz not null default now(),
  primary key (id, created_at)
) partition by range (created_at);

create table analytics_events_default    partition of analytics_events default;
create table analytics_events_2026_07_24 partition of analytics_events
  for values from ('2026-07-24 00:00:00+00') to ('2026-07-25 00:00:00+00');
create index on analytics_events (name, created_at desc);

-- ---------------------------------------------------------------------------
--  6. Recommendations — materialised per user, refreshed by the rec engine.
-- ---------------------------------------------------------------------------
create table recommendations (
  id          uuid primary key default app_uuid(),
  user_id     uuid not null references profiles(id) on delete cascade,
  entity_type text not null,
  entity_id   text not null,
  score       numeric(5, 4) not null default 0,
  reasons     text[] not null default '{}',
  shown       boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (user_id, entity_type, entity_id)
);
create index on recommendations (user_id, score desc);

-- ---------------------------------------------------------------------------
--  7. System settings — admin-managed platform config (key/value jsonb).
-- ---------------------------------------------------------------------------
create table system_settings (
  key        text primary key,
  value      jsonb not null default '{}',
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
--  8. Extra indexes — GIN on jsonb metadata for flexible attribute search.
-- ---------------------------------------------------------------------------
create index on businesses using gin (metadata);
create index on products   using gin (metadata);

-- ---------------------------------------------------------------------------
--  9. RLS for the new tables
-- ---------------------------------------------------------------------------
alter table organizations        enable row level security;
alter table organization_members enable row level security;
alter table domain_events        enable row level security;
alter table analytics_events     enable row level security;
alter table recommendations      enable row level security;
alter table system_settings      enable row level security;

create or replace function public.is_org_member(oid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from organization_members m where m.organization_id = oid and m.user_id = auth.uid());
$$;

create policy p_org_read   on organizations for select using (is_org_member(id));
create policy p_org_write  on organizations for all
  using (exists (select 1 from organization_members m where m.organization_id = id and m.user_id = auth.uid() and m.role in ('owner', 'admin')));
create policy p_orgmem_read on organization_members for select using (is_org_member(organization_id));
create policy p_orgmem_self on organization_members for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_rec         on recommendations for all using (user_id = auth.uid()) with check (user_id = auth.uid());
-- domain_events / analytics_events / system_settings: no client policy → service-role only.

-- Data-API grants for the new tables (RLS still governs rows).
grant select on organizations, organization_members, recommendations to anon, authenticated;
grant insert, update, delete on organization_members, recommendations to authenticated;

-- ---------------------------------------------------------------------------
--  10. Realtime — stream new domain events to authorised consumers.
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table domain_events;
alter publication supabase_realtime add table recommendations;
