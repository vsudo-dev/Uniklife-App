-- ============================================================================
--  0198_event_registration_unified.sql
--
--  ONE ANSWER TO "IS THIS PERSON GOING?"
--
--  Two tables answered it, and they did not talk to each other:
--
--    event_registrations  the RSVP — (event, user, going|interested). It drives
--                         attendee_count, the "X going" faces on the event page,
--                         the Going filter, the guest import and the whole
--                         mobile app.
--    event_orders         the ticket — a seat on one sitting, with money, a QR
--                         and check-in. 0183 built it deliberately apart from
--                         the RSVP, and for good reasons (one row per sitting,
--                         held/confirmed/cancelled, quantity).
--
--  Kept apart they were also kept ignorant of each other. A member who bought a
--  ticket on the web was not counted as going, did not appear in the faces, and
--  did not show on the organiser's guest list; a member who tapped "going" on
--  the phone was counted but held no ticket. Two registration buttons on one
--  event page, each half right.
--
--  The fix is not to merge the tables — 0183's reasons still hold — but to make
--  the ticket TELL the RSVP. A confirmed order marks the buyer as going; when a
--  buyer's last confirmed order is cancelled or refunded, the mark goes with it.
--  The RSVP stays the one place every surface reads "going" from, and the ticket
--  stays the one thing the door scans.
--
--  The trigger is SECURITY DEFINER because p_evreg_insert only lets a member
--  insert their own RSVP row (user_id = auth.uid()) — and the order that
--  confirms a seat may be confirmed by an admin reconciling a payment, whose
--  auth.uid() is not the buyer's.
-- ============================================================================

create or replace function public.tg_event_order_marks_going()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_still_confirmed boolean;
begin
  if new.state = 'confirmed'
     and (tg_op = 'INSERT' or old.state is distinct from new.state) then
    insert into public.event_registrations (event_id, user_id, status)
    values (new.event_id, new.user_id, 'going')
    on conflict (event_id, user_id) do update
      set status = 'going';
    return new;
  end if;

  if tg_op = 'UPDATE'
     and old.state = 'confirmed'
     and new.state in ('cancelled', 'refunded') then
    select exists (
      select 1 from public.event_orders o
       where o.event_id = new.event_id
         and o.user_id  = new.user_id
         and o.state    = 'confirmed'
         and o.id      <> new.id
    ) into v_still_confirmed;

    -- Only the ticket's own mark is withdrawn. Another confirmed sitting keeps
    -- them going; so does nothing else — an RSVP made by hand before any order
    -- existed cannot be told apart, and losing a seat someone paid for is the
    -- case that matters, not a stray "going" that lingers.
    if not v_still_confirmed then
      delete from public.event_registrations
       where event_id = new.event_id
         and user_id  = new.user_id
         and status   = 'going';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_event_order_marks_going on public.event_orders;
create trigger trg_event_order_marks_going
  after insert or update of state on public.event_orders
  for each row execute function public.tg_event_order_marks_going();

comment on function public.tg_event_order_marks_going() is
  'A confirmed ticket order marks its buyer as going in event_registrations; '
  'cancelling or refunding the last confirmed order withdraws that mark. Keeps '
  'attendee_count, the going faces, the guest list and the Going filter in step '
  'with the tickets the door actually scans.';

/* ---- Backfill: every seat already sold, counted ------------------------- */

insert into public.event_registrations (event_id, user_id, status)
select distinct o.event_id, o.user_id, 'going'
  from public.event_orders o
 where o.state = 'confirmed'
on conflict (event_id, user_id) do update
  set status = 'going';
