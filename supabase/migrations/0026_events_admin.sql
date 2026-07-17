-- ============================================================================
--  0026_events_admin.sql — platform admin can manage any event; reg analytics
-- ============================================================================

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) in (
    'unikbizpro@gmail.com'
  );
$$;

-- Events: host or platform admin can write/delete
drop policy if exists p_event_write on events;
create policy p_event_write on events for all
  using (host_id = auth.uid() or public.is_platform_admin())
  with check (host_id = auth.uid() or public.is_platform_admin());

-- Registrations: users manage own RSVP; admin can read all (analytics) + delete
drop policy if exists p_evreg on event_registrations;
drop policy if exists p_evreg_select on event_registrations;
drop policy if exists p_evreg_insert on event_registrations;
drop policy if exists p_evreg_delete on event_registrations;

create policy p_evreg_select on event_registrations for select
  using (user_id = auth.uid() or public.is_platform_admin());

create policy p_evreg_insert on event_registrations for insert
  with check (user_id = auth.uid());

create policy p_evreg_delete on event_registrations for delete
  using (user_id = auth.uid() or public.is_platform_admin());

grant execute on function public.is_platform_admin() to authenticated;
