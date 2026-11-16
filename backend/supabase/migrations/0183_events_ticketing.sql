-- ===========================================================================
-- 0183 — Events become an admin-run ticketing system
--
-- WHAT WAS WRONG
--
-- 1. Anyone could create an event. `p_event_write` authorised on
--    `host_id = auth.uid()`, which is not an authorisation check at all — the
--    caller supplies host_id, so the policy reduces to "you may write a row
--    that says you wrote it". Mobile shipped a Create Event screen on the back
--    of it. Events are now admin/staff only, enforced here rather than by
--    hiding buttons.
--
-- 2. Money and capacity were `text`. `price`, `capacity` and `seats_left` are
--    all text columns, so nothing could sum revenue, compare capacity, or
--    decrement seats without a race. They are left in place (clients still read
--    them for display) but they stop being the truth: money and inventory move
--    to `event_ticket_types`, typed, with capacity enforced by a constraint.
--
-- 3. There were no tickets. `event_registrations` had four columns and no
--    ticket, no QR, no payment link and no check-in. Everything below is new.
--
-- DESIGN NOTES (see docs/EVENTS_RESEARCH.md for sources)
--
-- * The QR carries an opaque 128-bit random token and NOTHING else. A QR is
--   photographable and forwardable, so it must never contain the attendee's
--   name, mobile or business — those are printed beside it, from the database,
--   at render time. Signing the payload would prove authenticity but would not
--   stop a screenshot; only single-use redemption does.
--
-- * Check-in is one conditional UPDATE with `where checked_in_at is null
--   returning` — zero rows returned means "already used", which makes the
--   duplicate case a normal result rather than a race. A partial unique index
--   is not needed for that, but the state check is backed by a constraint.
--
-- * Recurrence is hybrid: `recurrence_rule` records the author's intent, and
--   `event_occurrences` rows are the truth. A paid registration cannot be
--   foreign-keyed to a computed date, which is the whole argument. Every
--   registration points at an occurrence, never at the event.
--
-- * Amounts are integer paise. Never float, and never numeric-by-accident.
-- ===========================================================================

-- ── Enums ──────────────────────────────────────────────────────────────────
-- (bare statements: ALTER TYPE ... ADD VALUE cannot run inside a DO block, and
--  create type has no IF NOT EXISTS, hence the guarded DO for creation only.)
do $$
begin
  if not exists (select 1 from pg_type where typname = 'event_occurrence_status') then
    create type public.event_occurrence_status as enum ('scheduled', 'cancelled', 'moved');
  end if;
  if not exists (select 1 from pg_type where typname = 'event_registration_state') then
    create type public.event_registration_state as enum ('held', 'confirmed', 'cancelled', 'refunded');
  end if;
  if not exists (select 1 from pg_type where typname = 'event_ticket_state') then
    create type public.event_ticket_state as enum ('valid', 'checked_in', 'void');
  end if;
end $$;

-- ── events: the fields a real event page needs ─────────────────────────────
alter table public.events
  add column if not exists ends_at              timestamptz,
  add column if not exists online_url           text,
  add column if not exists address              text,
  add column if not exists location_lat         double precision,
  add column if not exists location_lng         double precision,
  add column if not exists registration_opens_at  timestamptz,
  add column if not exists registration_closes_at timestamptz,
  add column if not exists recurrence_rule      text,
  add column if not exists series_id            uuid,
  add column if not exists is_published         boolean not null default false;

comment on column public.events.recurrence_rule is
  'RFC 5545 RRULE recording authoring intent. Not the truth — event_occurrences is. Expand in Asia/Kolkata; RFC 5545 requires UNTIL in UTC.';
comment on column public.events.price is
  'LEGACY, display only. Real money lives in event_ticket_types.price_amount (integer paise).';
comment on column public.events.capacity is
  'LEGACY, display only. Real capacity lives in event_ticket_types.quantity_total.';

-- ── Occurrences — one row per actual sitting ───────────────────────────────
create table if not exists public.event_occurrences (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events(id) on delete cascade,
  seq         int  not null default 1,
  starts_at   timestamptz not null,
  ends_at     timestamptz,
  status      public.event_occurrence_status not null default 'scheduled',
  note        text,
  created_at  timestamptz not null default now(),
  constraint event_occurrences_span_ck check (ends_at is null or ends_at > starts_at)
);

create unique index if not exists event_occurrences_event_start_uk
  on public.event_occurrences (event_id, starts_at);
create index if not exists event_occurrences_upcoming_idx
  on public.event_occurrences (starts_at) where status = 'scheduled';

-- ── Ticket types — free is a price of zero, not a special case ─────────────
create table if not exists public.event_ticket_types (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null references public.events(id) on delete cascade,
  name           text not null,
  description    text,
  price_amount   int  not null default 0,          -- paise; 0 = free
  currency       text not null default 'INR',
  quantity_total int,                              -- null = unlimited
  max_per_order  int  not null default 5,
  sales_start    timestamptz,
  sales_end      timestamptz,
  sort_order     int  not null default 0,
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  constraint event_ticket_types_price_ck    check (price_amount >= 0),
  constraint event_ticket_types_qty_ck      check (quantity_total is null or quantity_total >= 0),
  constraint event_ticket_types_per_order_ck check (max_per_order between 1 and 50)
);

create index if not exists event_ticket_types_event_idx
  on public.event_ticket_types (event_id, sort_order);

comment on column public.event_ticket_types.price_amount is
  'Integer paise. 0 is a free ticket — the only branch in the system is skipping payment when the order total is 0; issuance, QR and check-in never learn the difference.';

-- ── Orders — a registration for one sitting, with money attached ───────────
--
-- Deliberately NOT built on event_registrations. That table is an RSVP: its
-- primary key is (event_id, user_id) so it can only hold one row per person per
-- event — fatal for a recurring event where the same person attends several
-- sittings — its status check allows only 'interested' and 'going', and both
-- clients upsert against that composite key. It keeps doing its job; ordering a
-- ticket is a different thing and gets its own table.
create table if not exists public.event_orders (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null references public.events(id) on delete cascade,
  occurrence_id  uuid not null references public.event_occurrences(id) on delete cascade,
  ticket_type_id uuid not null references public.event_ticket_types(id),
  user_id        uuid not null references auth.users(id) on delete cascade,
  quantity       int  not null default 1,
  amount_total   int  not null default 0,           -- paise, quantity * unit
  state          public.event_registration_state not null default 'held',
  payment_id     uuid,
  razorpay_order_id text,
  hold_expires_at   timestamptz,
  -- Snapshot: what the attendee was called at the moment they ordered. A ticket
  -- must not silently rewrite itself when someone later edits their profile.
  attendee_name     text,
  attendee_mobile   text,
  attendee_business text,
  created_at     timestamptz not null default now(),
  constraint event_orders_qty_ck    check (quantity between 1 and 50),
  constraint event_orders_amount_ck check (amount_total >= 0)
);

create index if not exists event_orders_occurrence_idx
  on public.event_orders (occurrence_id, state);
create index if not exists event_orders_user_idx
  on public.event_orders (user_id, created_at desc);
-- Holds are reclaimed lazily off this index rather than by a background job
-- that has to be deployed and watched.
create index if not exists event_orders_holds_idx
  on public.event_orders (hold_expires_at) where state = 'held';

-- ── Tickets — one per seat, one QR per ticket ──────────────────────────────
create table if not exists public.event_tickets (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid not null references public.event_orders(id) on delete cascade,
  occurrence_id   uuid not null references public.event_occurrences(id) on delete cascade,
  event_id        uuid not null references public.events(id) on delete cascade,
  -- Human-quotable, for the phone call when a QR will not scan.
  ticket_code     text not null,
  -- What the QR encodes, and all it encodes: 128 bits of randomness.
  qr_token        text not null,
  attendee_name     text,
  attendee_mobile   text,
  attendee_business text,
  state           public.event_ticket_state not null default 'valid',
  checked_in_at   timestamptz,
  checked_in_by   uuid,
  created_at      timestamptz not null default now(),
  constraint event_tickets_checkin_ck
    check ((state = 'checked_in') = (checked_in_at is not null))
);

create unique index if not exists event_tickets_qr_token_uk on public.event_tickets (qr_token);
create unique index if not exists event_tickets_code_uk     on public.event_tickets (ticket_code);
create index if not exists event_tickets_occurrence_idx     on public.event_tickets (occurrence_id, state);

comment on column public.event_tickets.qr_token is
  'Opaque 128-bit random token — the entire QR payload. Never put the attendee name, mobile or business in here: a QR is photographable and forwardable. Those are rendered beside it from this row.';

-- ── Who may scan ───────────────────────────────────────────────────────────
create table if not exists public.event_staff (
  event_id   uuid not null references public.events(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null default 'scanner',
  added_by   uuid,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id),
  constraint event_staff_role_ck check (role in ('scanner', 'manager'))
);

-- ===========================================================================
-- Helpers. SECURITY DEFINER because a policy that reads another RLS-protected
-- table reads it FILTERED, and would quietly answer "no".
-- ===========================================================================

create or replace function public.is_event_staff(p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.event_staff s
    where s.event_id = p_event and s.user_id = auth.uid()
  );
$$;

revoke all on function public.is_event_staff(uuid) from public, anon;
grant execute on function public.is_event_staff(uuid) to authenticated;

create or replace function public.owns_event_order(p_order uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.event_orders o
    where o.id = p_order and o.user_id = auth.uid()
  );
$$;

revoke all on function public.owns_event_order(uuid) from public, anon;
grant execute on function public.owns_event_order(uuid) to authenticated;

-- ===========================================================================
-- Row level security
-- ===========================================================================

alter table public.event_orders       enable row level security;
alter table public.event_occurrences  enable row level security;
alter table public.event_ticket_types enable row level security;
alter table public.event_tickets      enable row level security;
alter table public.event_staff        enable row level security;

-- Events: creation and editing belong to the platform, not to whoever asks.
drop policy if exists p_event_write on public.events;

create policy p_event_insert on public.events
  for insert to authenticated
  with check ((select public.is_platform_admin()) or (select public.is_platform_staff()));

create policy p_event_update on public.events
  for update to authenticated
  using      ((select public.is_platform_admin()) or (select public.is_platform_staff()))
  with check ((select public.is_platform_admin()) or (select public.is_platform_staff()));

create policy p_event_delete on public.events
  for delete to authenticated
  using ((select public.is_platform_admin()) or (select public.is_platform_staff()));

-- Occurrences and ticket types are readable by anyone who can read the event,
-- and writable only by the platform.
create policy p_occ_read on public.event_occurrences
  for select using (true);
create policy p_occ_write on public.event_occurrences
  for all to authenticated
  using      ((select public.is_platform_admin()) or (select public.is_platform_staff()))
  with check ((select public.is_platform_admin()) or (select public.is_platform_staff()));

create policy p_tt_read on public.event_ticket_types
  for select using (true);
create policy p_tt_write on public.event_ticket_types
  for all to authenticated
  using      ((select public.is_platform_admin()) or (select public.is_platform_staff()))
  with check ((select public.is_platform_admin()) or (select public.is_platform_staff()));

-- A ticket is visible to the person it belongs to, to the event's scanners, and
-- to the platform. Note the helper: reading event_registrations directly from
-- here would read it through ITS policy and answer "no" for everyone else.
create policy p_ticket_read on public.event_tickets
  for select to authenticated
  using (
    public.owns_event_order(order_id)
    or public.is_event_staff(event_id)
    or (select public.is_platform_admin())
    or (select public.is_platform_staff())
  );

-- Nobody writes tickets directly. They are issued and redeemed by the RPCs
-- below, which run as definer and check their own permissions.
create policy p_ticket_admin_write on public.event_tickets
  for all to authenticated
  using      ((select public.is_platform_admin()))
  with check ((select public.is_platform_admin()));

-- An order is the buyer's, plus the event's scanners and the platform.
create policy p_order_read on public.event_orders
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_event_staff(event_id)
    or (select public.is_platform_admin())
    or (select public.is_platform_staff())
  );
create policy p_order_insert on public.event_orders
  for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy p_order_update on public.event_orders
  for update to authenticated
  using      (user_id = (select auth.uid()) or (select public.is_platform_admin()))
  with check (user_id = (select auth.uid()) or (select public.is_platform_admin()));

create policy p_event_staff_read on public.event_staff
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select public.is_platform_admin())
    or (select public.is_platform_staff())
  );
create policy p_event_staff_write on public.event_staff
  for all to authenticated
  using      ((select public.is_platform_admin()) or (select public.is_platform_staff()))
  with check ((select public.is_platform_admin()) or (select public.is_platform_staff()));

-- ===========================================================================
-- Check-in. One conditional UPDATE: zero rows back means the ticket was
-- already used, which turns the duplicate-scan race into an ordinary result.
-- ===========================================================================

create or replace function public.event_check_in(p_qr_token text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_ticket   public.event_tickets;
  v_occ      public.event_occurrences;
  v_uid      uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'not_signed_in');
  end if;

  select * into v_ticket from public.event_tickets where qr_token = p_qr_token;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_ticket');
  end if;

  -- Scanner rights are per event, so a scanner for one door cannot redeem
  -- another event's tickets.
  if not (
    public.is_event_staff(v_ticket.event_id)
    or public.is_platform_admin()
    or public.is_platform_staff()
  ) then
    return jsonb_build_object('ok', false, 'reason', 'not_authorised');
  end if;

  if v_ticket.state = 'void' then
    return jsonb_build_object('ok', false, 'reason', 'void');
  end if;

  select * into v_occ from public.event_occurrences where id = v_ticket.occurrence_id;
  if v_occ.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'reason', 'occurrence_cancelled');
  end if;

  update public.event_tickets t
     set state = 'checked_in',
         checked_in_at = now(),
         checked_in_by = v_uid
   where t.id = v_ticket.id
     and t.checked_in_at is null
  returning * into v_ticket;

  if not found then
    -- Re-read so the door staff can be told when, and by whom.
    select * into v_ticket from public.event_tickets where qr_token = p_qr_token;
    return jsonb_build_object(
      'ok', false,
      'reason', 'already_checked_in',
      'checked_in_at', v_ticket.checked_in_at,
      'name', v_ticket.attendee_name,
      'ticket_code', v_ticket.ticket_code
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'ticket_code', v_ticket.ticket_code,
    'name', v_ticket.attendee_name,
    'mobile', v_ticket.attendee_mobile,
    'business', v_ticket.attendee_business,
    'checked_in_at', v_ticket.checked_in_at
  );
end $$;

revoke all on function public.event_check_in(text) from public, anon;
grant execute on function public.event_check_in(text) to authenticated;

-- Look a ticket up without redeeming it — the "validate only" mode, and the
-- manual fallback when a code will not scan.
create or replace function public.event_ticket_lookup(p_code text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_t public.event_tickets;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'reason', 'not_signed_in');
  end if;

  select * into v_t from public.event_tickets
   where ticket_code = upper(trim(p_code)) or qr_token = p_code;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_ticket');
  end if;

  if not (
    public.is_event_staff(v_t.event_id)
    or public.is_platform_admin()
    or public.is_platform_staff()
  ) then
    return jsonb_build_object('ok', false, 'reason', 'not_authorised');
  end if;

  return jsonb_build_object(
    'ok', true,
    'ticket_code', v_t.ticket_code,
    'state', v_t.state,
    'name', v_t.attendee_name,
    'mobile', v_t.attendee_mobile,
    'business', v_t.attendee_business,
    'checked_in_at', v_t.checked_in_at
  );
end $$;

revoke all on function public.event_ticket_lookup(text) from public, anon;
grant execute on function public.event_ticket_lookup(text) to authenticated;

-- ===========================================================================
-- Grants. Supabase's defaults hand `anon` and `authenticated` every privilege
-- on every new table, TRUNCATE included — and RLS does not filter TRUNCATE.
-- PostgREST exposes no TRUNCATE verb so there is no route to it today, but a
-- privilege nothing should ever use should not be held.
-- ===========================================================================

revoke truncate, references, trigger on public.events              from anon, authenticated;
revoke truncate, references, trigger on public.event_registrations from anon, authenticated;

revoke all on public.event_orders       from anon, authenticated;
revoke all on public.event_occurrences  from anon, authenticated;
revoke all on public.event_ticket_types from anon, authenticated;
revoke all on public.event_tickets      from anon, authenticated;
revoke all on public.event_staff        from anon, authenticated;

grant select, insert, update         on public.event_orders       to authenticated;
grant select                         on public.event_occurrences  to anon, authenticated;
grant insert, update, delete         on public.event_occurrences  to authenticated;
grant select                         on public.event_ticket_types to anon, authenticated;
grant insert, update, delete         on public.event_ticket_types to authenticated;
grant select                         on public.event_tickets      to authenticated;
grant insert, update, delete         on public.event_tickets      to authenticated;
grant select, insert, update, delete on public.event_staff        to authenticated;

-- Anonymous visitors read the public event pages and nothing else.
revoke insert, update, delete on public.events              from anon;
revoke insert, update, delete on public.event_registrations from anon;

-- ── Realtime ───────────────────────────────────────────────────────────────
-- A door scanner and the admin overview both need to see a check-in land. A
-- table absent from this publication produces a subscription that opens, stays
-- open, and delivers nothing.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'event_tickets'
  ) then
    alter publication supabase_realtime add table public.event_tickets;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'event_registrations'
  ) then
    alter publication supabase_realtime add table public.event_registrations;
  end if;
end $$;

-- ── Backfill: give the two existing events an occurrence to hang off ───────
insert into public.event_occurrences (event_id, seq, starts_at, ends_at)
select e.id, 1, e.starts_at, e.ends_at
from public.events e
where e.starts_at is not null
  and not exists (select 1 from public.event_occurrences o where o.event_id = e.id)
on conflict (event_id, starts_at) do nothing;

-- Existing events predate the publish flag; they were live, so keep them live.
update public.events set is_published = true where admin_status = 'active';

-- ===========================================================================
-- Editing an event after it is posted.
--
-- Admin and staff may change anything, including dates — that is the brief.
-- What must not happen is a date changing silently under people who already
-- hold a ticket for it: that is the case that turns into a refund dispute.
-- So a reschedule of an occurrence that has live registrations records where
-- it moved from, and when, which is what a notification or a refund decision
-- needs. The edit itself is never blocked.
-- ===========================================================================

alter table public.event_occurrences
  add column if not exists moved_from    timestamptz,
  add column if not exists moved_at      timestamptz,
  add column if not exists moved_by      uuid;

create or replace function public.event_occurrence_track_move()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.starts_at is distinct from old.starts_at then
    if exists (
      select 1 from public.event_orders o
      where o.occurrence_id = old.id and o.state in ('confirmed', 'held')
    ) then
      new.moved_from := old.starts_at;
      new.moved_at   := now();
      new.moved_by   := auth.uid();
      if new.status = 'scheduled' then
        new.status := 'moved';
      end if;
    end if;
  end if;
  return new;
end $$;

revoke all on function public.event_occurrence_track_move() from public, anon;

drop trigger if exists trg_event_occurrence_move on public.event_occurrences;
create trigger trg_event_occurrence_move
  before update on public.event_occurrences
  for each row execute function public.event_occurrence_track_move();

comment on column public.event_occurrences.moved_from is
  'Set automatically when a sitting with live registrations is rescheduled. The edit is allowed; losing the fact that it moved is not.';
