-- ===========================================================================
-- 0184 — Registering for an event, and being issued a ticket
--
-- Everything that creates a ticket lives here, as SECURITY DEFINER, because the
-- client must never be able to write `event_tickets` directly: a ticket is the
-- thing being sold, and the browser is not allowed to mint one.
--
-- THE RACE THAT MATTERS
--
-- Two people take the last seat at the same instant. Counting sold tickets and
-- then inserting is wrong at any isolation level Supabase runs by default — the
-- count is stale the moment it is read. Both functions below take a row lock on
-- the ticket type (`select … for update`) before counting, so the second caller
-- waits for the first to commit and then counts correctly.
--
-- HOLDS
--
-- A paid order reserves its seats as `held` with a ten-minute expiry, because
-- Razorpay has no equivalent of Stripe's `checkout.session.expired` to hand the
-- inventory back. Expired holds are reclaimed lazily, inside the same lock that
-- does the counting, so there is no background job to deploy and watch.
-- ===========================================================================

-- A short, human-quotable code. Crockford-ish alphabet: no I, L, O, U, so it
-- survives being read down a phone line at a noisy venue door.
create or replace function public.event_ticket_code()
returns text language sql volatile as $$
  select 'UB-' || string_agg(
    substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ',
           1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, 8);
$$;

revoke all on function public.event_ticket_code() from public, anon, authenticated;

-- ── How many seats are actually left ───────────────────────────────────────
-- Counts confirmed orders plus holds that have not expired. Call it only while
-- holding the ticket type row lock, or the answer is a guess.
create or replace function public.event_seats_taken(p_ticket_type uuid, p_occurrence uuid)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(sum(o.quantity), 0)::int
  from public.event_orders o
  where o.ticket_type_id = p_ticket_type
    and o.occurrence_id  = p_occurrence
    and (
      o.state = 'confirmed'
      or (o.state = 'held' and o.hold_expires_at > now())
    );
$$;

revoke all on function public.event_seats_taken(uuid, uuid) from public, anon;
grant execute on function public.event_seats_taken(uuid, uuid) to authenticated;

-- ── Issue the tickets for a confirmed order ────────────────────────────────
create or replace function public.event_issue_tickets(p_order uuid)
returns int language plpgsql volatile security definer set search_path = public as $$
declare
  v_o     public.event_orders;
  v_made  int := 0;
  v_code  text;
  i       int;
begin
  select * into v_o from public.event_orders where id = p_order;
  if not found then raise exception 'order not found'; end if;
  if v_o.state <> 'confirmed' then raise exception 'order is not confirmed'; end if;

  -- Idempotent: a webhook that arrives twice must not double-issue.
  select count(*) into v_made from public.event_tickets where order_id = p_order;
  if v_made > 0 then return 0; end if;

  for i in 1 .. v_o.quantity loop
    -- Collisions are vanishingly unlikely but the index is unique, so retry
    -- rather than fail a paid order over a coin flip.
    loop
      v_code := public.event_ticket_code();
      exit when not exists (select 1 from public.event_tickets where ticket_code = v_code);
    end loop;

    insert into public.event_tickets (
      order_id, occurrence_id, event_id, ticket_code, qr_token,
      attendee_name, attendee_mobile, attendee_business
    ) values (
      v_o.id, v_o.occurrence_id, v_o.event_id, v_code,
      -- 16 bytes of CSPRNG, hex encoded. The entire QR payload.
      -- Schema-qualified: pgcrypto lives in `extensions` on Supabase, and this
      -- function pins `search_path = public`, so the bare name is not visible.
      encode(extensions.gen_random_bytes(16), 'hex'),
      v_o.attendee_name, v_o.attendee_mobile, v_o.attendee_business
    );
    v_made := v_made + 1;
  end loop;

  return v_made;
end $$;

revoke all on function public.event_issue_tickets(uuid) from public, anon, authenticated;

-- ── Register ───────────────────────────────────────────────────────────────
-- Free tickets are confirmed and issued here and now. Paid ones come back as a
-- hold for the payment step. That is the only place in the system where free
-- and paid differ — issuance, QR and check-in never learn which it was.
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
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'not_signed_in');
  end if;
  if p_quantity is null or p_quantity < 1 then
    return jsonb_build_object('ok', false, 'reason', 'bad_quantity');
  end if;

  -- Lock the ticket type first. Everything after this is counted under it.
  select * into v_tt from public.event_ticket_types
   where id = p_ticket_type for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_ticket_type');
  end if;
  if not v_tt.active then
    return jsonb_build_object('ok', false, 'reason', 'ticket_type_inactive');
  end if;
  if p_quantity > v_tt.max_per_order then
    return jsonb_build_object('ok', false, 'reason', 'over_max_per_order',
                              'max', v_tt.max_per_order);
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
  if v_ev.registration_closes_at is not null
     and now() > v_ev.registration_closes_at then
    return jsonb_build_object('ok', false, 'reason', 'registration_closed');
  end if;
  if v_ev.registration_opens_at is not null
     and now() < v_ev.registration_opens_at then
    return jsonb_build_object('ok', false, 'reason', 'registration_not_open');
  end if;
  if v_tt.sales_end is not null and now() > v_tt.sales_end then
    return jsonb_build_object('ok', false, 'reason', 'sales_ended');
  end if;

  -- Capacity, counted under the lock taken above.
  if v_tt.quantity_total is not null then
    v_taken := public.event_seats_taken(p_ticket_type, p_occurrence);
    if v_taken + p_quantity > v_tt.quantity_total then
      return jsonb_build_object(
        'ok', false, 'reason', 'sold_out',
        'remaining', greatest(v_tt.quantity_total - v_taken, 0));
    end if;
  end if;

  -- Snapshot the attendee as they are right now. A ticket must not rewrite
  -- itself when someone later edits their profile.
  select p.name, p.phone, b.name as business
    into v_p
  from public.profiles p
  left join public.businesses b on b.id = p.active_business_id
  where p.id = v_uid;

  insert into public.event_orders (
    event_id, occurrence_id, ticket_type_id, user_id, quantity,
    amount_total, state, hold_expires_at,
    attendee_name, attendee_mobile, attendee_business
  ) values (
    v_tt.event_id, p_occurrence, p_ticket_type, v_uid, p_quantity,
    v_tt.price_amount * p_quantity,
    case when v_tt.price_amount = 0 then 'confirmed'::public.event_registration_state
         else 'held'::public.event_registration_state end,
    case when v_tt.price_amount = 0 then null else now() + interval '10 minutes' end,
    coalesce(v_p.name, 'Member'), v_p.phone, v_p.business
  )
  returning * into v_order;

  if v_order.state = 'confirmed' then
    perform public.event_issue_tickets(v_order.id);
    return jsonb_build_object(
      'ok', true, 'order_id', v_order.id, 'state', 'confirmed',
      'amount_total', v_order.amount_total, 'quantity', v_order.quantity);
  end if;

  return jsonb_build_object(
    'ok', true, 'order_id', v_order.id, 'state', 'held',
    'amount_total', v_order.amount_total, 'quantity', v_order.quantity,
    'hold_expires_at', v_order.hold_expires_at);
end $$;

revoke all on function public.event_register(uuid, uuid, int) from public, anon;
grant execute on function public.event_register(uuid, uuid, int) to authenticated;

-- ── Confirm a paid order ───────────────────────────────────────────────────
-- Called by the payment path once money is actually in. Deliberately NOT
-- granted to `authenticated`: a client that could call this could confirm its
-- own unpaid order. Service role only.
create or replace function public.event_confirm_order(
  p_order uuid,
  p_payment uuid default null,
  p_razorpay_order text default null
)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_o     public.event_orders;
  v_tt    public.event_ticket_types;
  v_taken int;
begin
  select * into v_o from public.event_orders where id = p_order;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_order');
  end if;

  -- Idempotent: two webhooks for one payment must confirm once.
  if v_o.state = 'confirmed' then
    return jsonb_build_object('ok', true, 'already', true, 'order_id', v_o.id);
  end if;
  if v_o.state in ('cancelled', 'refunded') then
    return jsonb_build_object('ok', false, 'reason', 'order_' || v_o.state);
  end if;

  -- The hold may have lapsed while the payment was in flight. Capacity is
  -- re-checked under the lock; if the seats are genuinely gone the caller is
  -- told so and must refund — money in hand is not a seat.
  select * into v_tt from public.event_ticket_types
   where id = v_o.ticket_type_id for update;

  if v_tt.quantity_total is not null then
    v_taken := public.event_seats_taken(v_o.ticket_type_id, v_o.occurrence_id);
    -- This order is itself counted only while its hold is live, so add it back
    -- when the hold has expired to avoid double counting.
    if v_o.hold_expires_at is not null and v_o.hold_expires_at <= now() then
      v_taken := v_taken + v_o.quantity;
    end if;
    if v_taken > v_tt.quantity_total then
      return jsonb_build_object('ok', false, 'reason', 'sold_out_after_payment',
                                'order_id', v_o.id, 'refund_required', true);
    end if;
  end if;

  update public.event_orders
     set state = 'confirmed',
         payment_id = coalesce(p_payment, payment_id),
         razorpay_order_id = coalesce(p_razorpay_order, razorpay_order_id),
         hold_expires_at = null
   where id = p_order
  returning * into v_o;

  perform public.event_issue_tickets(v_o.id);

  return jsonb_build_object('ok', true, 'order_id', v_o.id, 'quantity', v_o.quantity);
end $$;

revoke all on function public.event_confirm_order(uuid, uuid, text) from public, anon, authenticated;

-- ── The attendee's own tickets ─────────────────────────────────────────────
create or replace function public.my_event_tickets(p_event uuid default null)
returns table (
  ticket_id uuid, ticket_code text, qr_token text, state public.event_ticket_state,
  checked_in_at timestamptz, attendee_name text, attendee_mobile text,
  attendee_business text, event_id uuid, event_title text, cover_url text,
  venue text, address text, online_url text, mode text,
  starts_at timestamptz, ends_at timestamptz, occurrence_status public.event_occurrence_status
)
language sql stable security definer set search_path = public as $$
  select t.id, t.ticket_code, t.qr_token, t.state, t.checked_in_at,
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

-- ── The admin overview ─────────────────────────────────────────────────────
create or replace function public.event_admin_overview(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not (public.is_platform_admin() or public.is_platform_staff()
          or public.is_event_staff(p_event)) then
    return jsonb_build_object('ok', false, 'reason', 'not_authorised');
  end if;

  select jsonb_build_object(
    'ok', true,
    'orders_confirmed', count(*) filter (where o.state = 'confirmed'),
    'orders_held',      count(*) filter (where o.state = 'held' and o.hold_expires_at > now()),
    'seats_sold',       coalesce(sum(o.quantity) filter (where o.state = 'confirmed'), 0),
    -- Revenue in paise, from confirmed orders only. Held money is not money.
    'revenue_paise',    coalesce(sum(o.amount_total) filter (where o.state = 'confirmed'), 0),
    'tickets_issued',   (select count(*) from public.event_tickets t where t.event_id = p_event),
    'checked_in',       (select count(*) from public.event_tickets t
                          where t.event_id = p_event and t.state = 'checked_in')
  ) into v
  from public.event_orders o
  where o.event_id = p_event;

  return v;
end $$;

revoke all on function public.event_admin_overview(uuid) from public, anon;
grant execute on function public.event_admin_overview(uuid) to authenticated;
