-- ============================================================================
--  0224 — two-way user sync with a partner platform: the foundation
--
--  WHAT THIS IS FOR
--
--  Pull members (username, email, mobile, member level) from a partner
--  platform into this one, keep both sides in step when either changes, and
--  do it without hardcoding that partner's field names — so a second partner
--  later is configuration, not a rewrite.
--
--  This migration lays the schema and closes the two gaps that make outbound
--  sync impossible today. It does not itself talk to anyone: the edge
--  functions do that, and they are useless without these tables.
--
--  THE THREE THINGS THAT GO WRONG IN USER SYNC, AND WHERE EACH IS HANDLED
--
--  1. Matching on email. Emails change and collide; matching on them merges
--     two people into one account, and there is no undo. `sync_identity_links`
--     is the spine of this design: a partner's record id is bound to a
--     profile id once, and every later operation goes through that binding.
--     Nothing in this system is permitted to match on email.
--
--     This platform is especially exposed to that mistake: `profiles.email`
--     is nullable and carries no unique index, so an email match can return
--     several rows with no error.
--
--  2. Echo loops. We write to them, their webhook tells us about our own
--     write, we write again, forever. Two independent defences here:
--     `profiles.updated_by_origin` records who made a change, so the outbound
--     dispatcher can skip anything a connection itself wrote; and
--     `sync_outbound_correlations` remembers our recent writes for a few
--     minutes so an inbound echo can be recognised and dropped even when the
--     origin tag is lost in transit.
--
--  3. Nobody deciding who owns a field. The failure is not technical — the
--     sync works, and then two systems quietly fight over a phone number for
--     a month. `sync_field_ownership` forces the decision to be written down
--     per field per connection, and conflicts that cannot be resolved by
--     ownership are recorded in `sync_conflicts` rather than silently picked.
--
--  ENUM TRANSLATION IS THE ACTUAL DAY-ONE PROBLEM
--
--  Most "generic payload mapping" in practice is not clever expressions, it
--  is translating one system's vocabulary into another's. That is what
--  `sync_value_map` is for, and the member level is the case in point: this
--  platform stores lowercase `boss|ubm|msgb|sip|vkm`, and a partner may well
--  send `MSCB`, `MSGB `, `Boss BCM` or `Tier 3`. Without a lookup, an
--  unrecognised level does not error — `admin-import` coerces anything it
--  does not recognise to `boss`, the LOWEST level, and says nothing. Every
--  MSGB member arriving as `MSCB` would land as BOSS with no trace.
--
--  So `sync_value_map` has a hard rule attached: an unmapped value is a row
--  failure, never a default. Silently downgrading somebody's membership is
--  worse than refusing the row.
--
--  WHAT ELSE THIS FIXES
--
--  Member level changes currently emit no domain event at all — `emit_event`
--  is bound to `profiles` INSERT only — so a level change is invisible to
--  webhooks and cannot be pushed anywhere. And a level changed by the
--  importer or by raw SQL leaves no audit trace whatsoever. Both are fixed
--  below: `member_level_history` records every transition with its origin,
--  and `user.level_changed` is emitted for the dispatcher to pick up.
--
--  SECURITY POSTURE
--
--  A generic field mapper is, by construction, a data-export tool: whatever
--  it is allowed to name, it can exfiltrate. So the set of syncable columns
--  is fixed in SQL (`sync_syncable_columns()`), not in the mapping document,
--  because the mapping document is user input. Partner credentials are
--  stored as a Vault secret *reference*, never as plaintext in a table the
--  app role can read.
--
--  Consent is a column, not a promise: under the DPDP Act, sharing a
--  member's email and phone with another company is a distinct purpose, so
--  `profiles.sync_consent_at` gates outbound sharing from the first row
--  rather than being retrofitted across the member base later.
--
--  All tables here follow 0077: RLS on, no client policies, no grants —
--  reachable only by service-role edge functions, with staff read added
--  explicitly through the permission model 0219-0222 established.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
--  1. Connections — one row per partner platform.
-- ---------------------------------------------------------------------------

create table if not exists public.sync_connections (
  id                uuid primary key default gen_random_uuid(),
  key               text not null unique,           -- stable slug, e.g. 'uniklife_partner'
  name              text not null,
  base_url          text,                           -- partner API root, for pulls
  direction         text not null default 'both' check (direction in ('in','out','both')),
  active            boolean not null default false, -- ships off; turn on deliberately
  -- Credentials live in Vault. This is the secret NAME, not the secret.
  auth_secret_ref   text,
  -- Shared secret name for verifying their webhooks / signing ours.
  hmac_secret_ref   text,
  -- Safety valve: refuse a run that would touch more rows than this, so a
  -- partner bug cannot rewrite the whole member base in one sweep.
  max_rows_per_run  integer not null default 500 check (max_rows_per_run > 0),
  notes             text,
  created_by        uuid references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
--  2. Identity links — the spine. Never match on email.
-- ---------------------------------------------------------------------------

create table if not exists public.sync_identity_links (
  id             uuid primary key default gen_random_uuid(),
  connection_id  uuid not null references public.sync_connections(id) on delete cascade,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  external_id    text not null,
  -- Their version/ETag for this record, so we can tell a real change from a
  -- redelivery of one we already applied.
  remote_version text,
  last_pulled_at timestamptz,
  last_pushed_at timestamptz,
  created_at     timestamptz not null default now(),
  -- One partner record maps to one profile, and vice versa, per connection.
  unique (connection_id, external_id),
  unique (connection_id, user_id)
);

create index if not exists sync_links_user_idx on public.sync_identity_links (user_id);

-- ---------------------------------------------------------------------------
--  3. Field mapping + value translation.
--
--  `mapping` is a JSON document, one per connection per direction, shaped:
--
--    { "fields": [
--        { "target": "email",
--          "source": "$.contact.email_address",
--          "required": true },
--        { "target": "member_level",
--          "source": "$.membership.tier",
--          "value_map": "member_level",
--          "required": true }
--    ] }
--
--  `source` is a path into the partner payload. `value_map` names a set in
--  sync_value_map. Anything the mapper cannot resolve is a row failure.
-- ---------------------------------------------------------------------------

create table if not exists public.sync_field_mappings (
  id             uuid primary key default gen_random_uuid(),
  connection_id  uuid not null references public.sync_connections(id) on delete cascade,
  direction      text not null check (direction in ('in','out')),
  mapping        jsonb not null default '{"fields":[]}'::jsonb,
  version        integer not null default 1,
  updated_at     timestamptz not null default now(),
  unique (connection_id, direction)
);

-- Vocabulary translation. This is where MSCB -> msgb lives.
create table if not exists public.sync_value_map (
  id             uuid primary key default gen_random_uuid(),
  connection_id  uuid not null references public.sync_connections(id) on delete cascade,
  map_name       text not null,                    -- e.g. 'member_level'
  external_value text not null,
  local_value    text not null,
  created_at     timestamptz not null default now(),
  unique (connection_id, map_name, external_value)
);

-- Case/whitespace-insensitive lookup, because partner exports are untidy.
create unique index if not exists sync_value_map_ci_idx
  on public.sync_value_map (connection_id, map_name, lower(btrim(external_value)));

-- ---------------------------------------------------------------------------
--  4. Field ownership — who wins, decided in advance.
--
--  'local'  this platform owns it; inbound changes to it are ignored.
--  'remote' the partner owns it; local edits are overwritten on next sync.
--  'both'   contested — applied, but any disagreement is recorded as a
--           conflict rather than resolved silently.
-- ---------------------------------------------------------------------------

create table if not exists public.sync_field_ownership (
  connection_id   uuid not null references public.sync_connections(id) on delete cascade,
  canonical_field text not null,
  owner           text not null check (owner in ('local','remote','both')),
  primary key (connection_id, canonical_field)
);

-- ---------------------------------------------------------------------------
--  5. Inbound event log — dedupe, and a queue we can retry from.
--
--  The unique (connection_id, external_event_id) is the dedupe: a partner
--  redelivering the same event cannot apply it twice.
-- ---------------------------------------------------------------------------

create table if not exists public.sync_inbound_events (
  id                 uuid primary key default gen_random_uuid(),
  connection_id      uuid not null references public.sync_connections(id) on delete cascade,
  external_event_id  text not null,
  topic              text,
  payload            jsonb not null default '{}'::jsonb,
  status             text not null default 'pending'
                       check (status in ('pending','applied','skipped','failed')),
  skip_reason        text,
  error              text,
  attempts           integer not null default 0,
  received_at        timestamptz not null default now(),
  processed_at       timestamptz,
  unique (connection_id, external_event_id)
);

create index if not exists sync_inbound_pending_idx
  on public.sync_inbound_events (received_at) where status = 'pending';

-- ---------------------------------------------------------------------------
--  6. Outbound correlations — the echo filter.
--
--  Before pushing a change we record it here. An inbound event naming the
--  same record within the window is our own write coming back, and is
--  dropped. Swept by cron; short-lived by design.
-- ---------------------------------------------------------------------------

create table if not exists public.sync_outbound_correlations (
  id             uuid primary key default gen_random_uuid(),
  connection_id  uuid not null references public.sync_connections(id) on delete cascade,
  external_id    text not null,
  correlation_id uuid not null default gen_random_uuid(),
  field_hash     text,                              -- hash of the values we sent
  written_at     timestamptz not null default now()
);

create index if not exists sync_corr_lookup_idx
  on public.sync_outbound_correlations (connection_id, external_id, written_at desc);

-- ---------------------------------------------------------------------------
--  7. Pull cursors — incremental fetch watermark.
--
--  `watermark` advances to the time the run STARTED, not to the newest record
--  seen. Advancing to max(record.updated_at) silently drops anything modified
--  while the run was in flight.
-- ---------------------------------------------------------------------------

create table if not exists public.sync_cursors (
  connection_id  uuid not null references public.sync_connections(id) on delete cascade,
  resource       text not null default 'users',
  watermark      timestamptz,
  run_started_at timestamptz,
  last_ok        boolean,
  last_error     text,
  updated_at     timestamptz not null default now(),
  primary key (connection_id, resource)
);

-- ---------------------------------------------------------------------------
--  8. Conflicts and dead letters — both replayable, neither silent.
-- ---------------------------------------------------------------------------

create table if not exists public.sync_conflicts (
  id              uuid primary key default gen_random_uuid(),
  connection_id   uuid not null references public.sync_connections(id) on delete cascade,
  user_id         uuid references public.profiles(id) on delete cascade,
  canonical_field text not null,
  local_value     text,
  remote_value    text,
  resolution      text not null default 'unresolved'
                    check (resolution in ('unresolved','kept_local','kept_remote')),
  detected_at     timestamptz not null default now(),
  resolved_at     timestamptz,
  resolved_by     uuid references public.profiles(id) on delete set null
);

create index if not exists sync_conflicts_open_idx
  on public.sync_conflicts (detected_at) where resolution = 'unresolved';

create table if not exists public.sync_dead_letters (
  id             uuid primary key default gen_random_uuid(),
  connection_id  uuid not null references public.sync_connections(id) on delete cascade,
  direction      text not null check (direction in ('in','out')),
  payload        jsonb not null default '{}'::jsonb,
  error          text,
  attempts       integer not null default 0,
  created_at     timestamptz not null default now(),
  replayed_at    timestamptz
);

-- ---------------------------------------------------------------------------
--  9. Profile columns: origin tagging and consent.
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists updated_by_origin   text,
  add column if not exists sync_correlation_id uuid,
  add column if not exists sync_consent_at     timestamptz;

comment on column public.profiles.updated_by_origin is
  'Who last wrote this row: ''app'', ''admin'', ''import'', or ''sync:<connection key>''. The outbound dispatcher skips changes a connection made itself — the first line of defence against echo loops. See migration 0224.';

comment on column public.profiles.sync_consent_at is
  'When this member consented to their details being shared with partner platforms. Outbound sync MUST filter on this being non-null. Sharing email/phone with another company is a separate purpose under the DPDP Act; this is a WHERE clause, not a policy document.';

-- ---------------------------------------------------------------------------
--  10. The syncable-column allowlist, fixed in SQL.
--
--  The mapping document is user input. If it could name any column, it would
--  be an exfiltration primitive with an admin UI. The mapper must check every
--  target against this function, which is the only place the list exists.
-- ---------------------------------------------------------------------------

create or replace function public.sync_syncable_columns()
returns text[]
language sql
immutable
as $$
  select array[
    'handle',            -- username
    'name',
    'email',
    'phone',             -- mobile
    'uniklife_journey',  -- member level
    'city',
    'company'
  ]::text[];
$$;

comment on function public.sync_syncable_columns is
  'The only profile columns a sync connection may read or write. Deliberately a function and not a config row: the mapping document is user input, and a mapper that can name any column is a data-export tool. Never add a credential, token or payment column here. See migration 0224.';

-- ---------------------------------------------------------------------------
--  11. Member level history + the missing level-changed event.
--
--  Today a level change writes nothing anywhere: no history row, and no
--  domain event, because emit_event is bound to profiles INSERT only. So a
--  level set by the importer or by raw SQL is untraceable, and no webhook can
--  ever learn about it. Both are fixed here.
-- ---------------------------------------------------------------------------

create table if not exists public.member_level_history (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  from_level  text,
  to_level    text not null,
  origin      text,            -- mirrors profiles.updated_by_origin
  actor_id    uuid references public.profiles(id) on delete set null,
  changed_at  timestamptz not null default now()
);

create index if not exists member_level_history_user_idx
  on public.member_level_history (user_id, changed_at desc);

create or replace function public.tg_member_level_changed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.uniklife_journey is distinct from old.uniklife_journey then
    insert into public.member_level_history (user_id, from_level, to_level, origin, actor_id)
    values (new.id, old.uniklife_journey, new.uniklife_journey, new.updated_by_origin, auth.uid());

    -- Emitted for every change regardless of origin. The dispatcher, not the
    -- trigger, decides what to skip — a level change made by one connection
    -- still needs to reach the others, and the history row above must exist
    -- either way.
    insert into public.domain_events (topic, aggregate_type, aggregate_id, actor_id, payload)
    values (
      'user.level_changed',
      'profile',
      new.id::text,
      auth.uid(),
      jsonb_build_object(
        'user_id',   new.id,
        'from',      old.uniklife_journey,
        'to',        new.uniklife_journey,
        'origin',    new.updated_by_origin,
        'changed_at', now()
      )
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_member_level_changed on public.profiles;
create trigger trg_member_level_changed
  after update of uniklife_journey on public.profiles
  for each row
  execute function public.tg_member_level_changed();

-- ---------------------------------------------------------------------------
--  12. RLS. Service-role only for writes, staff read through the permission
--      model, matching 0077 and the enforcement 0219-0222 established.
-- ---------------------------------------------------------------------------

alter table public.sync_connections            enable row level security;
alter table public.sync_identity_links         enable row level security;
alter table public.sync_field_mappings         enable row level security;
alter table public.sync_value_map              enable row level security;
alter table public.sync_field_ownership        enable row level security;
alter table public.sync_inbound_events         enable row level security;
alter table public.sync_outbound_correlations  enable row level security;
alter table public.sync_cursors                enable row level security;
alter table public.sync_conflicts              enable row level security;
alter table public.sync_dead_letters           enable row level security;
alter table public.member_level_history        enable row level security;

-- Staff with integrations.read may look; nobody writes except service-role
-- (which bypasses RLS entirely). Writes stay in edge functions.
create policy p_sync_connections_read on public.sync_connections for select
  using ((select public.has_platform_permission('integrations.read')));
create policy p_sync_links_read on public.sync_identity_links for select
  using ((select public.has_platform_permission('integrations.read')));
create policy p_sync_mappings_read on public.sync_field_mappings for select
  using ((select public.has_platform_permission('integrations.read')));
create policy p_sync_valuemap_read on public.sync_value_map for select
  using ((select public.has_platform_permission('integrations.read')));
create policy p_sync_ownership_read on public.sync_field_ownership for select
  using ((select public.has_platform_permission('integrations.read')));
create policy p_sync_inbound_read on public.sync_inbound_events for select
  using ((select public.has_platform_permission('integrations.read')));
create policy p_sync_cursors_read on public.sync_cursors for select
  using ((select public.has_platform_permission('integrations.read')));
create policy p_sync_conflicts_read on public.sync_conflicts for select
  using ((select public.has_platform_permission('integrations.read')));
create policy p_sync_dead_read on public.sync_dead_letters for select
  using ((select public.has_platform_permission('integrations.read')));

-- A member may see their own level history; staff need users.read.
create policy p_level_history_read on public.member_level_history for select
  using (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('users.read'))
  );

-- Correlations are pure machinery and hold no member data worth showing.
-- No read policy: service-role only.

commit;
