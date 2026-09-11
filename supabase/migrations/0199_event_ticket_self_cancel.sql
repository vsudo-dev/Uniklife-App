-- ============================================================================
--  0199_event_ticket_self_cancel.sql
--
--  A member can take back a free registration.
--
--  Registration on the event page is now one card, and once someone is in it
--  offers "Cancel your registration" — the same affordance Luma gives, and the
--  one that stops a no-show sitting on a seat somebody else wanted. Two things
--  stood in the way:
--
--    1. my_event_tickets did not say which ORDER a ticket came from, and the
--       cancel RPC takes an order. The ticket row carries order_id; the
--       function simply never returned it.
--    2. event_cancel_order let a buyer abandon a HELD order only. A confirmed
--       one was staff-only — right for a paid seat, where cancelling means a
--       refund somebody has to make, and wrong for a free one, where the only
--       consequence is the seat going back on offer.
--
--  So: the holder may cancel their own order when it is held, or when it is
--  confirmed and cost nothing. Paid confirmed orders stay with staff, and the
--  0198 trigger withdraws the "going" mark either way.
-- ============================================================================

-- A `returns table` shape cannot be changed in place.
drop function if exists public.my_event_tickets(uuid);

create or replace function public.my_event_tickets(p_event uuid default null)
returns table (
  ticket_id uuid, order_id uuid, ticket_code text, qr_token text,
  state public.event_ticket_state, checked_in_at timestamptz,
  attendee_name text, attendee_mobile text, attendee_business text,
  event_id uuid, event_title text, cover_url text,
  venue text, address text, online_url text, mode text,
  starts_at timestamptz, ends_at timestamptz,
  occurrence_status public.event_occurrence_status
)
language sql stable security definer set search_path = public as $$
  select t.id, t.order_id, t.ticket_code, t.qr_token, t.state, t.checked_in_at,
         t.attendee_name, t.attendee_mobile, t.attendee_business,
         e.id, e.title, e.cover_url, e.venue, e.address, e.online_url, e.mode,
         o.starts_at, o.ends_at, o.status
  from public.event_tickets t
  join public.event_orders   ord on ord.id = t.order_id
  join public.event_occurrences o on o.id = t.occurrence_id
  join public.events         e on e.id = t.event_id
  where ord.user_id = auth.uid()
    and (p_event is null or t.event_id = p_event)
  order by o.starts_at desc;
$$;

revoke all on function public.my_event_tickets(uuid) from public, anon;
grant execute on function public.my_event_tickets(uuid) to authenticated;

create or replace function public.event_cancel_order(p_order uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_o public.event_orders; v_uid uuid := auth.uid();
begin
  select * into v_o from public.event_orders where id = p_order;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_order');
  end if;
  if v_o.state in ('cancelled', 'refunded') then
    return jsonb_build_object('ok', true);
  end if;

  -- The buyer may abandon a hold, or give back a seat that cost nothing.
  -- A paid seat is a refund, and refunds are made by people.
  if not (
    (v_o.user_id = v_uid and (v_o.state = 'held' or (v_o.state = 'confirmed' and v_o.amount_total = 0)))
    or public.is_platform_admin() or public.is_platform_staff()
  ) then
    return jsonb_build_object('ok', false, 'reason', 'not_authorised');
  end if;

  update public.event_orders set state = 'cancelled', hold_expires_at = null where id = p_order;
  update public.event_tickets set state = 'void' where order_id = p_order and state = 'valid';
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.event_cancel_order(uuid) from public, anon;
grant execute on function public.event_cancel_order(uuid) to authenticated;
