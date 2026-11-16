-- ============================================================================
--  Reports moderation — admin can list/update all reports; realtime queue.
--  App still email-gates /admin; policies match CMS/AI pattern for operators.
-- ============================================================================

-- Snapshot fields so the queue stays readable even if the post is removed.
alter table public.reports
  add column if not exists subject_label text,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

-- Authenticated operators can read the full queue (admin UI is email-gated).
drop policy if exists p_report_admin_read on public.reports;
create policy p_report_admin_read on public.reports
  for select
  to authenticated
  using (true);

-- Reporters keep insert; operators may update status / notes.
drop policy if exists p_report_admin_update on public.reports;
create policy p_report_admin_update on public.reports
  for update
  to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

grant select, insert, update on public.reports to authenticated;

-- Realtime so admin moderation refreshes live.
do $$
begin
  execute 'alter publication supabase_realtime add table public.reports';
exception
  when duplicate_object then null;
  when others then
    raise notice 'reports realtime: %', sqlerrm;
end $$;
