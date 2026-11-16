-- ===========================================================================
-- 0185 — Payment links, GST, and confirming an order by hand
--
-- THE PAYMENT MODEL, AND WHY IT IS SHAPED THIS WAY
--
-- The brief is that an admin pastes a Razorpay payment link into the composer,
-- rather than the platform creating orders through Razorpay's API. That choice
-- has one unavoidable consequence, and it is better stated here than discovered
-- later:
--
--   A payment link made by hand in the Razorpay dashboard is the SAME link for
--   every buyer. Nothing in the resulting webhook says which of our orders was
--   paid. Razorpay can only tell us "someone paid ₹500 on link X".
--
-- So there are two paths, and both exist on purpose:
--
--   1. AUTOMATIC — `event_confirm_order`, driven by the webhook, used when the
--      payment carries something that identifies the order: `reference_id`, or
--      `notes.uniklife_order_id`. That happens when the link is per-order, or
--      when the platform later moves to the Orders API. The function is service
--      role only; a client that could call it could confirm its own unpaid
--      order.
--
--   2. MANUAL — `event_mark_order_paid`, admin/staff only, for the pasted
--      shared-link case. The admin sees the payment in Razorpay, ticks the
--      order off in the attendee list, and tickets are issued. Every use is
--      recorded with who did it and against what reference, because "I marked
--      it paid" is exactly the action someone will need to audit later.
--
-- GST
--
-- The rate is chosen per ticket type in the composer rather than assumed,
-- because the correct rate for a B2B meetup ticket is a question for a CA and
-- not for this file. Both the rate and the computed tax are SNAPSHOT onto the
-- order, so changing the rate next month does not silently restate what someone
-- already paid. Indian ticket prices are normally tax-inclusive, so that is the
-- default, but exclusive is supported because some organisers quote net.
-- ===========================================================================

alter table public.event_ticket_types
  add column if not exists payment_link_url text,
  add column if not exists gst_rate      numeric(5,2) not null default 18,
  add column if not exists gst_inclusive boolean      not null default true;

alter table public.event_ticket_types
  drop constraint if exists event_ticket_types_gst_ck;
alter table public.event_ticket_types
  add constraint event_ticket_types_gst_ck check (gst_rate >= 0 and gst_rate <= 40);

comment on column public.event_ticket_types.payment_link_url is
  'Razorpay payment link, pasted by an admin. A hand-made link is shared by every buyer, so its webhook cannot say which order was paid — see event_mark_order_paid.';
comment on column public.event_ticket_types.gst_rate is
  'Per ticket type, chosen in the composer. Snapshot onto the order at purchase so a later rate change cannot restate a completed sale.';

alter table public.event_orders
  add column if not exists gst_rate       numeric(5,2) not null default 0,
  add column if not exists gst_amount     int          not null default 0,
  add column if not exists paid_reference text,
  add column if not exists confirmed_by   uuid,
  add column if not exists confirmed_at   timestamptz;

-- ── The tax split, in paise ───────────────────────────────────────────────
-- Integer arithmetic throughout: a rounding difference of one paisa is a
-- reconciliation mismatch, and floats guarantee them eventually.
create or replace function public.event_gst_component(
  p_amount int, p_rate numeric, p_inclusive boolean
) returns int
language sql immutable as $$
  select case
    when p_rate is null or p_rate <= 0 or p_amount <= 0 then 0
    when p_inclusive then
      -- tax = gross − gross / (1 + rate)
      p_amount - round(p_amount / (1 + p_rate / 100.0))::int
    else
      round(p_amount * p_rate / 100.0)::int
  end;
$$;

revoke all on function public.event_gst_component(int, numeric, boolean) from public, anon;
grant execute on function public.event_gst_component(int, numeric, boolean) to authenticated;

-- ── Registering now records the tax it was sold under ─────────────────────
create or replace function public.event_register(
  p_occurrence uuid,
  p_ticket_type uuid,
  p_quantity int default 1
)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_tt    public.event_ticket_types;
  v_occ   public.event_occurrences;
  v_ev    public.events;
  v_taken int;
  v_order public.event_orders;
  v_p     record;
  v_net   int;
  v_gross int;
  v_gst   int;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'not_signed_in');
  end if;
  if p_quantity is null or p_quantity < 1 then
    return jsonb_build_object('ok', false, 'reason', 'bad_quantity');
  end if;

  select * into v_tt from public.event_ticket_types where id = p_ticket_type for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_ticket_type');
  end if;
  if not v_tt.active then
    return jsonb_build_object('ok', false, 'reason', 'ticket_type_inactive');
  end if;
  if p_quantity > v_tt.max_per_order then
    return jsonb_build_object('ok', false, 'reason', 'over_max_per_order', 'max', v_tt.max_per_order);
  end if;

  select * into v_occ from public.event_occurrences where id = p_occurrence;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_occurrence');
  end if;
  if v_occ.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'reason', 'occurrence_cancelled');
  end if;
  if v_occ.event_id <> v_tt.event_id then
    return jsonb_build_object('ok', false, 'reason', 'mismatched_event');
  end if;

  select * into v_ev from public.events where id = v_tt.event_id;
  if not coalesce(v_ev.is_published, false) then
    return jsonb_build_object('ok', false, 'reason', 'event_not_published');
  end if;
  if v_ev.registration_closes_at is not null and now() > v_ev.registration_closes_at then
    return jsonb_build_object('ok', false, 'reason', 'registration_closed');
  end if;
  if v_ev.registration_opens_at is not null and now() < v_ev.registration_opens_at then
    return jsonb_build_object('ok', false, 'reason', 'registration_not_open');
  end if;
  if v_tt.sales_end is not null and now() > v_tt.sales_end then
    return jsonb_build_object('ok', false, 'reason', 'sales_ended');
  end if;

  if v_tt.quantity_total is not null then
    v_taken := public.event_seats_taken(p_ticket_type, p_occurrence);
    if v_taken + p_quantity > v_tt.quantity_total then
      return jsonb_build_object('ok', false, 'reason', 'sold_out',
                                'remaining', greatest(v_tt.quantity_total - v_taken, 0));
    end if;
  end if;

  -- What is charged, and what part of it is tax.
  v_net := v_tt.price_amount * p_quantity;
  if v_tt.gst_inclusive then
    v_gross := v_net;
  else
    v_gross := v_net + public.event_gst_component(v_net, v_tt.gst_rate, false);
  end if;
  v_gst := public.event_gst_component(v_gross, v_tt.gst_rate, true);

  select p.name, p.phone, b.name as business into v_p
  from public.profiles p
  left join public.businesses b on b.id = p.active_business_id
  where p.id = v_uid;

  insert into public.event_orders (
    event_id, occurrence_id, ticket_type_id, user_id, quantity,
    amount_total, gst_rate, gst_amount, state, hold_expires_at,
    attendee_name, attendee_mobile, attendee_business
  ) values (
    v_tt.event_id, p_occurrence, p_ticket_type, v_uid, p_quantity,
    v_gross, v_tt.gst_rate, case when v_gross = 0 then 0 else v_gst end,
    case when v_gross = 0 then 'confirmed'::public.event_registration_state
         else 'held'::public.event_registration_state end,
    case when v_gross = 0 then null else now() + interval '30 minutes' end,
    coalesce(v_p.name, 'Member'), v_p.phone, v_p.business
  )
  returning * into v_order;

  if v_order.state = 'confirmed' then
    perform public.event_issue_tickets(v_order.id);
    return jsonb_build_object('ok', true, 'order_id', v_order.id, 'state', 'confirmed',
      'amount_total', v_order.amount_total, 'gst_amount', v_order.gst_amount,
      'quantity', v_order.quantity);
  end if;

  -- A pasted payment link is followed by a human paying in another tab, then an
  -- admin ticking it off. Ten minutes was a machine-to-machine timeout; thirty
  -- is the least that survives that round trip.
  return jsonb_build_object('ok', true, 'order_id', v_order.id, 'state', 'held',
    'amount_total', v_order.amount_total, 'gst_amount', v_order.gst_amount,
    'gst_rate', v_order.gst_rate, 'quantity', v_order.quantity,
    'payment_link_url', v_tt.payment_link_url,
    'hold_expires_at', v_order.hold_expires_at);
end $$;

revoke all on function public.event_register(uuid, uuid, int) from public, anon;
grant execute on function public.event_register(uuid, uuid, int) to authenticated;

-- ── Confirming by hand ────────────────────────────────────────────────────
-- The pasted-link path. Admin/staff only, and it records who did it: this is
-- the one action in the whole flow where a human asserts that money arrived,
-- so it must never be anonymous.
create or replace function public.event_mark_order_paid(
  p_order uuid,
  p_reference text default null
)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_o public.event_orders; v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'not_signed_in');
  end if;
  if not (public.is_platform_admin() or public.is_platform_staff()) then
    return jsonb_build_object('ok', false, 'reason', 'not_authorised');
  end if;

  select * into v_o from public.event_orders where id = p_order;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_order');
  end if;
  if v_o.state = 'confirmed' then
    return jsonb_build_object('ok', true, 'already', true, 'order_id', v_o.id);
  end if;
  if v_o.state in ('cancelled', 'refunded') then
    return jsonb_build_object('ok', false, 'reason', 'order_' || v_o.state);
  end if;

  update public.event_orders
     set state = 'confirmed',
         paid_reference = coalesce(p_reference, paid_reference),
         confirmed_by = v_uid,
         confirmed_at = now(),
         hold_expires_at = null
   where id = p_order
  returning * into v_o;

  perform public.event_issue_tickets(v_o.id);
  return jsonb_build_object('ok', true, 'order_id', v_o.id, 'quantity', v_o.quantity);
end $$;

revoke all on function public.event_mark_order_paid(uuid, text) from public, anon;
grant execute on function public.event_mark_order_paid(uuid, text) to authenticated;

-- Releasing a hold, for when someone did not pay after all.
create or replace function public.event_cancel_order(p_order uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_o public.event_orders; v_uid uuid := auth.uid();
begin
  select * into v_o from public.event_orders where id = p_order;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_order');
  end if;
  -- The buyer may abandon their own hold; only staff may cancel a confirmed one.
  if not (
    (v_o.user_id = v_uid and v_o.state = 'held')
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

-- ── Webhook support ───────────────────────────────────────────────────────
-- Razorpay redelivers. Dedupe on its own event id so a replay cannot issue a
-- second set of tickets.
create table if not exists public.event_payment_events (
  id            text primary key,          -- x-razorpay-event-id
  order_id      uuid,
  kind          text,
  amount        int,
  raw           jsonb,
  received_at   timestamptz not null default now()
);

alter table public.event_payment_events enable row level security;

create policy p_evpay_read on public.event_payment_events
  for select to authenticated
  using ((select public.is_platform_admin()) or (select public.is_platform_staff()));

revoke all on public.event_payment_events from anon, authenticated;
grant select on public.event_payment_events to authenticated;

comment on table public.event_payment_events is
  'Every Razorpay webhook we accept, keyed by its own event id so a redelivery is a no-op. Written by the edge function as service role.';

-- Find a held order from whatever the payment managed to carry.
create or replace function public.event_find_order_for_payment(
  p_reference text default null,
  p_amount int default null,
  p_contact text default null
)
returns uuid language sql stable security definer set search_path = public as $$
  select o.id
  from public.event_orders o
  where o.state = 'held'
    and (
      -- Best case: the payment names the order outright.
      (p_reference is not null and (o.id::text = p_reference or o.razorpay_order_id = p_reference))
      -- Otherwise fall back to amount plus phone number, newest first. This is
      -- a guess, and the caller treats it as one.
      or (p_reference is null
          and p_amount is not null and o.amount_total = p_amount
          and p_contact is not null
          and right(regexp_replace(coalesce(o.attendee_mobile,''), '\D', '', 'g'), 10)
              = right(regexp_replace(p_contact, '\D', '', 'g'), 10))
    )
  order by o.created_at desc
  limit 1;
$$;

revoke all on function public.event_find_order_for_payment(text, int, text) from public, anon, authenticated;
