-- ===========================================================================
-- 0148 — Import mappings, so a migration can be run twice
--
-- The course and learner importers are re-run: the first pass of a real
-- migration is never the last one. Without a record of "source course 4821 is
-- this row", a second run creates a second copy of everything, and the only
-- way to tell the duplicates apart is by hand.
--
-- These tables hold that record on the SERVER rather than in a local file
-- beside the script, so a re-run from another machine — or by another person —
-- still resolves to the same rows.
--
-- `source_id` is whatever the source platform calls its own record. It is text
-- because every platform disagrees: integers, uuids, slugs.
-- ===========================================================================

create table if not exists public.course_import_map (
  source_id  text primary key,
  course_id  uuid not null references public.courses(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.learner_import_map (
  source_id  text primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Going the other way: "which source record produced this course?" is the
-- question asked when something looks wrong after a run.
create index if not exists course_import_map_course_idx
  on public.course_import_map (course_id);
create index if not exists learner_import_map_user_idx
  on public.learner_import_map (user_id);

comment on table public.course_import_map is
  'Maps a source platform course id to the imported course. Makes the importer idempotent.';
comment on table public.learner_import_map is
  'Maps a source platform learner id to the imported profile. Makes the learner importer idempotent.';

-- Migration bookkeeping is staff-only. RLS on with no policies means service
-- role (the importer) reads and writes it and nobody else sees it at all,
-- which is the correct blast radius for a table of foreign identifiers.
alter table public.course_import_map enable row level security;
alter table public.learner_import_map enable row level security;
