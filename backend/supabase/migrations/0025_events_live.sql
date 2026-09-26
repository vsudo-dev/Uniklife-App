-- ============================================================================
--  0025_events_live.sql — attendee_count sync + realtime event_registrations
-- ============================================================================

-- Keep attendee_count accurate when users register / cancel
create or replace function bump_event_attendee_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    update events
      set attendee_count = attendee_count + 1
    where id = NEW.event_id;
    return NEW;
  elsif TG_OP = 'DELETE' then
    update events
      set attendee_count = greatest(0, attendee_count - 1)
    where id = OLD.event_id;
    return OLD;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_event_attendee_count on event_registrations;
create trigger trg_event_attendee_count
  after insert or delete on event_registrations
  for each row execute function bump_event_attendee_count();

-- Reconcile existing counts
update events e
set attendee_count = coalesce((
  select count(*)::int from event_registrations r where r.event_id = e.id
), 0);

-- Host can always manage their events (already in RLS); ensure grants
grant select on events to anon, authenticated;
grant insert, update, delete on events to authenticated;
grant select, insert, delete on event_registrations to authenticated;

-- Realtime for live list + RSVP badges
do $$
begin
  alter publication supabase_realtime add table events;
exception when duplicate_object then null;
when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table event_registrations;
exception when duplicate_object then null;
when others then null;
end $$;
