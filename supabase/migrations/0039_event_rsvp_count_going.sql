-- ============================================================================
--  0039_event_rsvp_count_going.sql
--  attendee_count tracks "going" only; updates when status changes.
-- ============================================================================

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

update events e
set attendee_count = coalesce((
  select count(*)::int
  from event_registrations r
  where r.event_id = e.id
    and coalesce(r.status, 'going') = 'going'
), 0);
