-- A deal roadmap needs a date for every stage it draws.
--
-- rfqs already records created_at, awarded_at and completed_at, and quotes record
-- created_at / accepted_at / declined_at. The one stage with no timestamp is
-- in_progress: set_rfq_stage() writes completed_at but nothing when work starts, so
-- a roadmap would show "Work started" with no date beside it — which looks like a
-- bug rather than missing data.

alter table public.rfqs
  add column if not exists started_at timestamptz;

comment on column public.rfqs.started_at is
  'When the awarded supplier began work (status -> in_progress). Drives the deal roadmap.';

/**
 * Record started_at on the in_progress transition.
 *
 * Patched by rewriting only the one UPDATE statement inside set_rfq_stage, NOT by
 * replacing the function body. The original also posts a chat message to the
 * thread and returns a specific shape; replacing it wholesale silently drops both,
 * which is exactly the mistake made with accept_quote in 0081 and had to be undone.
 */
do $do$
declare
  v_src text;
  v_old text := 'completed_at = case when p_status = ''completed'' then now() else completed_at end';
  v_new text := 'completed_at = case when p_status = ''completed'' then now() else completed_at end,
         started_at = case when p_status = ''in_progress'' then coalesce(started_at, now()) else started_at end';
begin
  select pg_get_functiondef(p.oid) into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'set_rfq_stage'
   limit 1;

  if v_src is null then
    raise notice 'set_rfq_stage not found — skipping started_at patch';
    return;
  end if;
  if position('started_at' in v_src) > 0 then
    raise notice 'set_rfq_stage already records started_at';
    return;
  end if;
  if position(v_old in v_src) = 0 then
    -- Fail loudly rather than silently leaving the roadmap without a start date.
    raise exception 'set_rfq_stage body changed — started_at patch needs review';
  end if;

  execute replace(v_src, v_old, v_new);
end
$do$;

-- Backfill: a deal already in progress should not show a blank start date. awarded_at
-- is the closest truthful stand-in — work cannot have begun before it was awarded.
update public.rfqs
   set started_at = awarded_at
 where status in ('in_progress', 'completed')
   and started_at is null
   and awarded_at is not null;
