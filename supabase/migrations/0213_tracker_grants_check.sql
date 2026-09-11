-- Assert the tracker install is actually reachable by a signed-in member.
--
-- Exposing the schema (0211) only means the API will answer for it; whether a
-- caller gets anything back is decided by the grants in 0208 and the policies
-- on each table. An anonymous request is correctly refused with "permission
-- denied for schema tracker", and that same message would appear for a
-- signed-in member too if any grant were missing — so this checks the grants
-- rather than trusting that they took.
--
-- It writes nothing. If any check fails the migration fails, which is the
-- point: a silent half-install is what produced the "Invalid schema" report in
-- the first place.

do $$
declare
  missing text[] := '{}';
  t text;
begin
  if not has_schema_privilege('authenticated', 'tracker', 'usage') then
    missing := missing || 'usage on schema tracker'::text;
  end if;

  foreach t in array array[
    'habit_logs','daily_steps','daily_water','water_events','workout_logs',
    'habit_exemptions','weekly_progress','daily_submissions','submission_files',
    'program_weeks','program_settings','enrollments']
  loop
    if not has_table_privilege('authenticated', 'tracker.' || t, 'select') then
      missing := missing || ('select on tracker.' || t)::text;
    end if;
    if not (select relrowsecurity from pg_class c
              join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'tracker' and c.relname = t) then
      missing := missing || ('row-level security on tracker.' || t)::text;
    end if;
  end loop;

  foreach t in array array[
    'tracker.enroll(text)', 'tracker.submit_weekly(int,text,boolean)',
    'tracker.submit_daily(int,text,text)', 'tracker.review_weekly(uuid,text,text)',
    'tracker.my_summary()']
  loop
    if not has_function_privilege('authenticated', t, 'execute') then
      missing := missing || ('execute on ' || t)::text;
    end if;
  end loop;

  -- anon must have nothing here.
  if has_schema_privilege('anon', 'tracker', 'usage') then
    missing := missing || 'anon can reach the tracker schema and should not'::text;
  end if;

  if array_length(missing, 1) is not null then
    raise exception 'tracker install incomplete: %', array_to_string(missing, '; ');
  end if;

  raise notice 'tracker grants OK: authenticated can read all 12 tables (RLS on) and call the RPCs; anon cannot reach the schema';
end $$;
