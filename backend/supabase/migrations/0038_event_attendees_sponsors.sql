-- ============================================================================
--  0038_event_attendees_sponsors.sql
--  • RSVP status: interested | going
--  • Hosts can read who registered for their events
--  • User-managed sponsors & partners on events (jsonb)
-- ============================================================================

-- RSVP interest vs attending ------------------------------------------------
alter table public.event_registrations
  add column if not exists status text not null default 'going'
    check (status in ('interested', 'going'));

create index if not exists event_registrations_event_status_idx
  on public.event_registrations (event_id, status);

comment on column public.event_registrations.status is
  'interested = showed interest; going = confirmed attendance';

-- Sponsors & partners (host-editable) ---------------------------------------
alter table public.events
  add column if not exists sponsors jsonb not null default '[]'::jsonb,
  add column if not exists partners jsonb not null default '[]'::jsonb;

comment on column public.events.sponsors is
  'JSON array of {name, tier?, blurb?, logo_url?, website?} managed by host';
comment on column public.events.partners is
  'JSON array of {name, blurb?, logo_url?, website?} managed by host';

-- Hosts + staff can list attendees for an event -----------------------------
drop policy if exists p_evreg_select on public.event_registrations;
create policy p_evreg_select on public.event_registrations for select
  using (
    user_id = auth.uid()
    or public.is_platform_admin()
    or public.is_platform_staff()
    or exists (
      select 1
      from public.events e
      where e.id = event_registrations.event_id
        and e.host_id = auth.uid()
        and e.deleted_at is null
    )
  );

-- Allow users to update their own RSVP status (interested ↔ going)
drop policy if exists p_evreg_update on public.event_registrations;
create policy p_evreg_update on public.event_registrations for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant update on public.event_registrations to authenticated;

-- attendee_count = people marked "going" only (not merely interested)
create or replace function bump_event_attendee_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    if coalesce(NEW.status, 'going') = 'going' then
      update events
        set attendee_count = attendee_count + 1
      where id = NEW.event_id;
    end if;
    return NEW;
  elsif TG_OP = 'DELETE' then
    if coalesce(OLD.status, 'going') = 'going' then
      update events
        set attendee_count = greatest(0, attendee_count - 1)
      where id = OLD.event_id;
    end if;
    return OLD;
  elsif TG_OP = 'UPDATE' then
    if coalesce(OLD.status, 'going') is distinct from coalesce(NEW.status, 'going') then
      if coalesce(OLD.status, 'going') = 'going' and coalesce(NEW.status, 'going') <> 'going' then
        update events set attendee_count = greatest(0, attendee_count - 1) where id = NEW.event_id;
      elsif coalesce(OLD.status, 'going') <> 'going' and coalesce(NEW.status, 'going') = 'going' then
        update events set attendee_count = attendee_count + 1 where id = NEW.event_id;
      end if;
    end if;
    return NEW;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_event_attendee_count on event_registrations;
create trigger trg_event_attendee_count
  after insert or update of status or delete on event_registrations
  for each row execute function bump_event_attendee_count();

-- Reconcile going-only counts
update events e
set attendee_count = coalesce((
  select count(*)::int
  from event_registrations r
  where r.event_id = e.id
    and coalesce(r.status, 'going') = 'going'
), 0);
