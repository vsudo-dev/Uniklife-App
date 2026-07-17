-- ============================================================================
--  0037_event_media_moderation.sql
--  Event cover + logo + gallery media; admin review status for fraud control.
--  Hosts can edit their events; platform staff can verify / suspend / delete.
-- ============================================================================

alter table public.events
  add column if not exists logo_url text,
  add column if not exists gallery jsonb not null default '[]'::jsonb,
  add column if not exists admin_status text not null default 'active'
    check (admin_status in ('active', 'pending', 'suspended', 'rejected')),
  add column if not exists admin_note text;

create index if not exists events_admin_status_idx
  on public.events (admin_status)
  where deleted_at is null;

comment on column public.events.cover_url is 'Wide cover image for the event page hero';
comment on column public.events.logo_url is 'Square event logo / mark';
comment on column public.events.gallery is 'JSON array of {url,label?} images — what the event includes';
comment on column public.events.admin_status is 'active | pending | suspended | rejected — staff moderation';

-- Host or platform staff can write / delete events
drop policy if exists p_event_write on public.events;
create policy p_event_write on public.events for all
  using (
    host_id = auth.uid()
    or public.is_platform_admin()
    or public.is_platform_staff()
  )
  with check (
    host_id = auth.uid()
    or public.is_platform_admin()
    or public.is_platform_staff()
  );

-- Public/authenticated read: hide soft-deleted; suspended still readable by host/staff
drop policy if exists p_event_read on public.events;
create policy p_event_read on public.events for select
  using (
    deleted_at is null
    and (
      admin_status in ('active', 'pending')
      or host_id = auth.uid()
      or public.is_platform_admin()
      or public.is_platform_staff()
    )
  );

-- Registrations: staff can read all for moderation analytics
drop policy if exists p_evreg_select on public.event_registrations;
create policy p_evreg_select on public.event_registrations for select
  using (
    user_id = auth.uid()
    or public.is_platform_admin()
    or public.is_platform_staff()
  );

drop policy if exists p_evreg_delete on public.event_registrations;
create policy p_evreg_delete on public.event_registrations for delete
  using (
    user_id = auth.uid()
    or public.is_platform_admin()
    or public.is_platform_staff()
  );
