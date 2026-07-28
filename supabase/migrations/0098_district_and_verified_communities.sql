-- Districts, official communities, and the bookkeeping a 10,000-row import needs.
--
-- Three things the schema had no place for:
--
--   district   The import is organised by district and users are auto-tagged to the
--              community for theirs. `city` cannot stand in: Kochi is a city in
--              Ernakulam district, and several districts contain a city of the same
--              name, so collapsing them makes the tagging wrong in both directions.
--
--   verified   Admin-created communities are official; user-created ones are not.
--              The admin "Verify" button existed and showed a toast without writing
--              anything, so nothing was ever actually verified.
--
--   job rows   A 10,000-row import will have bad rows in it. Without a record of
--              which ones and why, the only recovery is re-importing everything and
--              hoping idempotency holds.

/* ---------------------------- district columns --------------------------- */

alter table public.profiles   add column if not exists district text;
alter table public.businesses add column if not exists district text;
alter table public.communities add column if not exists district text;

-- District lookup is by name, case- and space-insensitively, because it arrives from
-- a spreadsheet where "ernakulam", "Ernakulam" and " Ernakulam " are all the same
-- district. Expression indexes so that comparison stays cheap across 10k rows.
create index if not exists profiles_district_idx
  on public.profiles (lower(btrim(district))) where district is not null;
create index if not exists businesses_district_idx
  on public.businesses (lower(btrim(district))) where district is not null;

/* ------------------------- official / verified --------------------------- */

alter table public.communities
  add column if not exists verified boolean not null default false,
  add column if not exists verified_at timestamptz,
  add column if not exists verified_by uuid references auth.users(id) on delete set null;

-- At most one community per district can be THE district community; a second one
-- would make "which community does this user get tagged to" ambiguous. Only
-- verified (admin-created) communities claim a district, so the constraint is
-- partial — and it has to come after `verified` exists.
create unique index if not exists communities_district_uq
  on public.communities (lower(btrim(district)))
  where district is not null and deleted_at is null and verified;

comment on column public.communities.verified is
  'Admin-created / admin-endorsed. Surfaced to members as "Official". User-created communities are false and stay false unless staff verify them.';

create index if not exists communities_verified_idx
  on public.communities (verified) where deleted_at is null;

/* --------------------------- import job records -------------------------- */

create table if not exists public.user_import_jobs (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid references auth.users(id) on delete set null,
  source_name  text,
  -- 'running' until the browser stops sending chunks; there is no server-side
  -- worker, so a job left in 'running' means the tab was closed mid-import.
  status       text not null default 'running',
  dry_run      boolean not null default false,
  total_rows   integer not null default 0,
  created_count integer not null default 0,
  updated_count integer not null default 0,
  skipped_count integer not null default 0,
  failed_count  integer not null default 0,
  options      jsonb not null default '{}'::jsonb,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  created_at   timestamptz not null default now()
);

-- Only the rows that FAILED are kept. Storing all 10,000 outcomes would be mostly
-- noise; the failures are the only ones anyone needs to act on, and they are what
-- the admin downloads to fix and re-import.
create table if not exists public.user_import_errors (
  id         uuid primary key default gen_random_uuid(),
  job_id     uuid not null references public.user_import_jobs(id) on delete cascade,
  row_number integer,
  email      text,
  reason     text not null,
  raw        jsonb,
  created_at timestamptz not null default now()
);

create index if not exists user_import_errors_job_idx
  on public.user_import_errors (job_id, row_number);

alter table public.user_import_jobs   enable row level security;
alter table public.user_import_errors enable row level security;

-- Staff only, both ways. These rows contain the email addresses and phone numbers of
-- everyone in the import file.
drop policy if exists p_import_jobs_staff on public.user_import_jobs;
create policy p_import_jobs_staff on public.user_import_jobs
  for all using ((select is_platform_staff())) with check ((select is_platform_staff()));

drop policy if exists p_import_errors_staff on public.user_import_errors;
create policy p_import_errors_staff on public.user_import_errors
  for all using ((select is_platform_staff())) with check ((select is_platform_staff()));

revoke all on public.user_import_jobs   from anon;
revoke all on public.user_import_errors from anon;
