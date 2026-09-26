-- ============================================================================
--  0230 — make the bulk importer's member-level write actually land
--
--  THE BUG
--
--  `admin-import` writes member levels for a whole chunk in one call:
--
--      sb.from("profiles").upsert(journeyWrites, { onConflict: "id" })
--
--  PostgREST compiles that to an INSERT ... ON CONFLICT, and an INSERT must
--  satisfy every NOT NULL column that has no default. `profiles.handle` is
--  NOT NULL with no default and is not in the payload, so the statement is
--  rejected before it reaches the conflict clause:
--
--      null value in column "handle" of relation "profiles"
--      violates not-null constraint
--
--  The call site logs that and continues, by design —
--  "a failed stage write must not fail the import". So every import has
--  reported complete success while **every member landed on the default
--  level, BOSS**, whatever the sheet said. The rows are created by
--  `p_import_user_row` first, so the accounts are real and correct in every
--  other respect; only the level is wrong, and nothing anywhere says so.
--
--  This is the same failure the misspelling guard was added for earlier
--  today, one layer further down: that guard stops a bad level being written,
--  and this stops a good one being silently dropped. At 5,000 members it is
--  the difference between a member base and five thousand BOSSes.
--
--  THE FIX
--
--  An UPDATE, which is what was meant — it touches only the named columns and
--  so cannot trip over `handle`. Set-based via `jsonb_to_recordset`, so a
--  chunk of any size is one statement and one round trip rather than a query
--  per member.
--
--  It updates only rows that already exist. The importer creates the profile
--  before this runs, so a missing id means something failed earlier, and
--  inventing a row here would hide that.
-- ============================================================================

begin;

create or replace function public.import_set_member_levels(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    return 0;
  end if;

  with wanted as (
    select x.id, lower(btrim(x.level)) as level
    from jsonb_to_recordset(p_rows) as x(id uuid, level text)
    where x.id is not null
      and lower(btrim(x.level)) in ('boss', 'ubm', 'msgb', 'sip', 'vkm')
  ), applied as (
    update public.profiles p
       set uniklife_journey = w.level,
           uniklife_enrolled = true,
           updated_by_origin = 'import',
           updated_at = now()
      from wanted w
     where p.id = w.id
       and p.uniklife_journey is distinct from w.level
    returning 1
  )
  select count(*) into n from applied;

  return coalesce(n, 0);
end;
$$;

-- service_role only: this is the importer's own path, and it writes a field
-- that decides what a member can see. Nothing client-side should reach it.
revoke all on function public.import_set_member_levels(jsonb) from public, anon, authenticated;
grant execute on function public.import_set_member_levels(jsonb) to service_role;

comment on function public.import_set_member_levels is
  'Sets member levels for a batch of already-created profiles, for admin-import. An UPDATE rather than an upsert because PostgREST compiles upsert to INSERT ... ON CONFLICT, which fails on profiles.handle being NOT NULL with no default — that failure was swallowed and left every bulk-imported member on BOSS. Returns the number of rows actually changed. See migration 0230.';

commit;
