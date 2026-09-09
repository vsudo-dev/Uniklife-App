-- ============================================================================
--  0162 — The affiliate programme, rebuilt
--
--  WHY THIS REPLACES 0161
--
--  0161 was never applied to any database, and it must not be. Three of its
--  decisions lose real money:
--
--   1. `record_affiliate_conversion` was granted to `anon`, took the sale
--      amount as an argument, and credited the partner's balance from it. Any
--      person on the internet could call it in a loop with someone's affiliate
--      code and mint an unbounded balance, then request a payout of it.
--   2. The partner UPDATE policy allowed `user_id = auth.uid()` on every
--      column, so a partner could simply write their own `pending_balance_inr`.
--   3. Nothing was idempotent. The same order id could be recorded any number
--      of times, each one crediting again.
--
--  The rules this schema is built on:
--
--   · MONEY IS NEVER CLIENT-SUPPLIED. A conversion is created from a row the
--     platform already trusts — a `payments` row that reached `success`, or a
--     staff member's explicit entry — never from a number in a request body.
--   · BALANCES ARE DERIVED, NOT STORED. `affiliate_balances` is a view over the
--     ledger. A cached column is a number that can disagree with the truth, and
--     the disagreement is always discovered after the payout.
--   · A PARTNER CAN EDIT THEIR PAYOUT DETAILS AND NOTHING ELSE. Enforced with
--     column privileges, because an RLS policy cannot restrict columns.
--   · EVERY CREDIT IS IDEMPOTENT, keyed on the payment that caused it.
--   · ONE LEVEL, ALWAYS. There is no column here for an affiliate's affiliate,
--     and there must never be one. Paying a person for recruiting other
--     earners is what the Prize Chits and Money Circulation Schemes (Banning)
--     Act 1978 exists to stop, and Indian state enforcement material reads it
--     directly onto referral-marketing schemes. A second tier is not a feature
--     request; it is a different and prohibited business.
--
--  WHAT IT MODELS, in the platform's own terms
--
--  An OFFER is a thing worth promoting: a course, an event, a membership
--  plan, a cohort programme, or the platform itself. A partner APPLIES to an
--  offer and staff approve — the user asked for exactly this, and it is also
--  what stops a general "join once" programme from putting a ₹35,000 cohort in
--  front of someone who has never seen it. An approved application is an
--  ENROLMENT, and it is what makes a tracked link work.
--
--  Courses and events on this platform are free today and the only live
--  commerce is subscriptions, so offers can also carry an external
--  `payment_link_url`. Those sales cannot be observed by the database, which is
--  why a conversion records HOW it was attributed and staff confirm the ones
--  the platform did not see itself.
-- ============================================================================

-- ---------------------------------------------------------------- partners --

create table if not exists public.affiliate_partners (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null unique references public.profiles(id) on delete cascade,
  code                text not null unique,
  status              text not null default 'pending'
    check (status in ('pending', 'active', 'suspended', 'rejected')),
  tier                text not null default 'standard'
    check (tier in ('standard', 'silver', 'gold')),

  /* Payout destination. The partner owns these fields and only these. */
  payout_method       text not null default 'upi' check (payout_method in ('upi', 'bank')),
  payout_upi          text,
  payout_bank_name    text,
  payout_bank_acc     text,
  payout_bank_ifsc    text,
  payout_beneficiary  text,
  pan                 text,
  gstin               text,

  /* Why they were rejected or suspended, so the portal can say so. */
  status_note         text,
  applied_at          timestamptz not null default now(),
  approved_at         timestamptz,
  approved_by         uuid references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists idx_aff_partners_status on public.affiliate_partners (status);
create index if not exists idx_aff_partners_code on public.affiliate_partners (lower(code));

-- ------------------------------------------------------------------ offers --

create table if not exists public.affiliate_offers (
  id                   uuid primary key default gen_random_uuid(),
  slug                 text not null unique,
  title                text not null,
  summary              text,
  kind                 text not null
    check (kind in ('course', 'event', 'membership', 'programme', 'platform')),

  /* Point at a real row where one exists. `plan_key` for memberships because
     that is what `payments` records and what attribution will match on. */
  course_id            uuid references public.courses(id) on delete set null,
  event_id             uuid references public.events(id) on delete set null,
  plan_key             text,

  /* Display price. Authoritative only for offers the platform does not sell
     itself; for a membership the payment row is the truth. */
  price_inr            numeric(12,2) not null default 0,
  currency             text not null default 'INR',

  commission_kind      text not null default 'percent'
    check (commission_kind in ('percent', 'flat')),
  /* Bands that hold up in this market (see docs/AFFILIATE_MARKET_RESEARCH.md):
     recorded course 30%, cohort/coaching 15% because mentor hours scale with
     seats, membership 20%, event ticket 10% or a flat rupee amount. */
  commission_value     numeric(10,2) not null default 0
    check (commission_value >= 0),

  /* Memberships renew. 0 = first payment only, n = pay across n months,
     null = for as long as the subscription lives.

     Twelve is the default because the two operators with the most data both
     moved off lifetime: Kajabi replaced flat-30%-forever with a first-month
     bounty plus a 10/15/20 ladder and a 12-month inactivity cliff, and Circle
     runs a rolling 12-month window. Lifetime stays reachable for a creator who
     wants to fund it from their own share. */
  recurring_months     integer default 12 check (recurring_months is null or recurring_months >= 0),

  /* How long after a click a purchase still counts. Sixty days is the
     surveyed norm, and generous is the right error here: on this audience the
     link is shared into WhatsApp, opened in an in-app browser, and may cross
     to the native app before anyone pays. */
  cookie_days          integer not null default 60 check (cookie_days between 1 and 365),

  /* A credit is not spendable the moment it appears. Refunds run 14 days, so
     the money is held past that before it can be drawn. */
  hold_days            integer not null default 30 check (hold_days between 0 and 180),

  /* Where the buyer goes. An external link is how courses, events and cohorts
     are sold until the platform sells them itself. */
  landing_path         text,
  payment_link_url     text,

  /* Staff approve applications when this is on. */
  requires_application boolean not null default true,
  eligibility_note     text,

  /* Assets a partner needs in order to actually sell. */
  cover_url            text,
  badge_label          text,
  swipe_headline       text,
  swipe_body           text,

  active               boolean not null default true,
  sort_order           integer not null default 0,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),

  /* Half the sale is already an outlier in this market. Anything above it is
     a misplaced decimal point, and the database is the last place that can
     still catch one before it is paid. */
  constraint aff_offer_percent_sane
    check (commission_kind <> 'percent' or commission_value <= 50)
);

create index if not exists idx_aff_offers_kind on public.affiliate_offers (kind, active);
create index if not exists idx_aff_offers_plan on public.affiliate_offers (plan_key) where plan_key is not null;

-- ------------------------------------------------------------- enrolments --
-- A partner's application to promote one offer. Approved rows are what make a
-- tracked link resolve, so this table is the on/off switch per offer.

create table if not exists public.affiliate_enrollments (
  id            uuid primary key default gen_random_uuid(),
  partner_id    uuid not null references public.affiliate_partners(id) on delete cascade,
  offer_id      uuid not null references public.affiliate_offers(id) on delete cascade,
  status        text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'paused')),
  pitch         text,
  decided_at    timestamptz,
  decided_by    uuid references public.profiles(id) on delete set null,
  decision_note text,
  created_at    timestamptz not null default now(),
  unique (partner_id, offer_id)
);

create index if not exists idx_aff_enroll_partner on public.affiliate_enrollments (partner_id, status);
create index if not exists idx_aff_enroll_offer on public.affiliate_enrollments (offer_id, status);

-- ---------------------------------------------------------------- clicks ---
-- Attribution evidence. Deliberately thin: enough to resolve a purchase to a
-- partner inside the cookie window, and no more personal data than that.

create table if not exists public.affiliate_clicks (
  id           bigserial primary key,
  partner_id   uuid not null references public.affiliate_partners(id) on delete cascade,
  offer_id     uuid references public.affiliate_offers(id) on delete set null,
  visitor_key  text not null,
  landed_on    text,
  referrer     text,
  created_at   timestamptz not null default now()
);

create index if not exists idx_aff_clicks_visitor on public.affiliate_clicks (visitor_key, created_at desc);
create index if not exists idx_aff_clicks_partner on public.affiliate_clicks (partner_id, created_at desc);

-- ----------------------------------------------------------- conversions ---
-- The money ledger. One row per credited sale.

create table if not exists public.affiliate_conversions (
  id                uuid primary key default gen_random_uuid(),
  partner_id        uuid not null references public.affiliate_partners(id) on delete restrict,
  offer_id          uuid references public.affiliate_offers(id) on delete set null,
  buyer_id          uuid references public.profiles(id) on delete set null,

  /* How this was attributed, because not every sale is one the platform saw. */
  source            text not null default 'payment'
    check (source in ('payment', 'manual', 'webhook')),

  /* The payment this credit is for. Unique, so a retry cannot pay twice. */
  payment_id        uuid references public.payments(id) on delete set null,
  external_ref      text,

  sale_amount_inr   numeric(12,2) not null check (sale_amount_inr >= 0),
  commission_inr    numeric(12,2) not null check (commission_inr >= 0),
  rate_kind         text not null check (rate_kind in ('percent', 'flat')),
  rate_value        numeric(10,2) not null,

  /* pending → approved → paid, or reversed on a refund. Only approved and paid
     rows are money the partner can draw. */
  status            text not null default 'pending'
    check (status in ('pending', 'approved', 'reversed', 'paid')),

  /* When the refund window closes on this credit. Staff can approve earlier;
     the portal uses it to tell a partner when money becomes drawable instead
     of leaving them to guess. */
  mature_at         timestamptz,
  note              text,
  created_at        timestamptz not null default now(),
  approved_at       timestamptz,
  reversed_at       timestamptz,
  payout_id         uuid
);

create unique index if not exists uq_aff_conv_payment
  on public.affiliate_conversions (payment_id) where payment_id is not null;
create unique index if not exists uq_aff_conv_external
  on public.affiliate_conversions (offer_id, external_ref) where external_ref is not null;
create index if not exists idx_aff_conv_partner on public.affiliate_conversions (partner_id, created_at desc);
create index if not exists idx_aff_conv_status on public.affiliate_conversions (status);

-- --------------------------------------------------------------- payouts ---

create table if not exists public.affiliate_payouts (
  id               uuid primary key default gen_random_uuid(),
  partner_id       uuid not null references public.affiliate_partners(id) on delete restrict,
  amount_inr       numeric(12,2) not null check (amount_inr > 0),
  status           text not null default 'requested'
    check (status in ('requested', 'processing', 'paid', 'rejected')),
  channel          text not null default 'upi' check (channel in ('upi', 'bank')),
  address          text not null,

  /* Commission to a resident is TDS-deductible under s.194H — 2% once the
     partner crosses ₹20,000 in a financial year, and 20% if they have given no
     PAN. It is deducted on the commission EXCLUDING GST (CBDT Circular
     23/2017), which is why the GSTIN is captured separately on the partner.

     Recorded per payout, not derived, so a partner's statement reconciles with
     their Form 26AS and so a later rate change cannot silently rewrite history.

     Deliberately absent: any 206AB "non-filer" higher-rate check. Those
     sections were omitted with effect from 1 April 2025. */
  tds_rate_pct     numeric(5,2) not null default 0 check (tds_rate_pct >= 0),
  tds_inr          numeric(12,2) not null default 0 check (tds_inr >= 0),
  gst_inr          numeric(12,2) not null default 0 check (gst_inr >= 0),
  net_paid_inr     numeric(12,2),

  reference        text,
  reject_reason    text,
  requested_at     timestamptz not null default now(),
  processed_at     timestamptz,
  processed_by     uuid references public.profiles(id) on delete set null
);

create index if not exists idx_aff_payouts_partner on public.affiliate_payouts (partner_id, requested_at desc);
create index if not exists idx_aff_payouts_status on public.affiliate_payouts (status);

do $$ begin
  alter table public.affiliate_conversions
    add constraint fk_aff_conv_payout foreign key (payout_id)
    references public.affiliate_payouts(id) on delete set null;
exception when duplicate_object then null; end $$;

-- --------------------------------------------------------------- balances --
-- Derived, never stored. Approved and paid credits are earnings; requested and
-- processing payouts are already spoken for even though no money has moved.

create or replace view public.affiliate_balances as
select
  p.id as partner_id,
  p.user_id,
  coalesce(e.approved_inr, 0)  as approved_inr,
  coalesce(e.pending_inr, 0)   as pending_inr,
  coalesce(e.reversed_inr, 0)  as reversed_inr,
  coalesce(o.paid_inr, 0)      as paid_inr,
  coalesce(o.locked_inr, 0)    as locked_inr,
  greatest(coalesce(e.approved_inr, 0) - coalesce(o.paid_inr, 0) - coalesce(o.locked_inr, 0), 0)
    as available_inr
from public.affiliate_partners p
left join (
  select partner_id,
         sum(commission_inr) filter (where status in ('approved', 'paid')) as approved_inr,
         sum(commission_inr) filter (where status = 'pending')             as pending_inr,
         sum(commission_inr) filter (where status = 'reversed')            as reversed_inr
  from public.affiliate_conversions group by partner_id
) e on e.partner_id = p.id
left join (
  select partner_id,
         sum(amount_inr) filter (where status = 'paid')                       as paid_inr,
         sum(amount_inr) filter (where status in ('requested', 'processing')) as locked_inr
  from public.affiliate_payouts group by partner_id
) o on o.partner_id = p.id;

-- ------------------------------------------------------------------- RLS ---
-- auth.uid() and is_platform_staff() are wrapped in a scalar subquery so the
-- planner runs them once per query rather than once per row (the convention
-- migration 0057 applied across every existing policy).

alter table public.affiliate_partners    enable row level security;
alter table public.affiliate_offers      enable row level security;
alter table public.affiliate_enrollments enable row level security;
alter table public.affiliate_clicks      enable row level security;
alter table public.affiliate_conversions enable row level security;
alter table public.affiliate_payouts     enable row level security;

drop policy if exists p_aff_offers_read on public.affiliate_offers;
create policy p_aff_offers_read on public.affiliate_offers
  for select to authenticated, anon
  using (active = true or (select public.is_platform_staff()));

drop policy if exists p_aff_offers_staff on public.affiliate_offers;
create policy p_aff_offers_staff on public.affiliate_offers
  for all to authenticated
  using ((select public.is_platform_staff()))
  with check ((select public.is_platform_staff()));

drop policy if exists p_aff_partners_read on public.affiliate_partners;
create policy p_aff_partners_read on public.affiliate_partners
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_platform_staff()));

/* A partner may edit their own row. Which COLUMNS they may edit is settled by
   the column grants below, not here — RLS has no column granularity, and this
   is exactly the gap 0161 fell through. */
drop policy if exists p_aff_partners_self_update on public.affiliate_partners;
create policy p_aff_partners_self_update on public.affiliate_partners
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists p_aff_partners_staff on public.affiliate_partners;
create policy p_aff_partners_staff on public.affiliate_partners
  for all to authenticated
  using ((select public.is_platform_staff()))
  with check ((select public.is_platform_staff()));

drop policy if exists p_aff_enroll_read on public.affiliate_enrollments;
create policy p_aff_enroll_read on public.affiliate_enrollments
  for select to authenticated
  using (
    exists (select 1 from public.affiliate_partners p
            where p.id = affiliate_enrollments.partner_id and p.user_id = (select auth.uid()))
    or (select public.is_platform_staff())
  );

drop policy if exists p_aff_enroll_staff on public.affiliate_enrollments;
create policy p_aff_enroll_staff on public.affiliate_enrollments
  for all to authenticated
  using ((select public.is_platform_staff()))
  with check ((select public.is_platform_staff()));

drop policy if exists p_aff_conv_read on public.affiliate_conversions;
create policy p_aff_conv_read on public.affiliate_conversions
  for select to authenticated
  using (
    exists (select 1 from public.affiliate_partners p
            where p.id = affiliate_conversions.partner_id and p.user_id = (select auth.uid()))
    or (select public.is_platform_staff())
  );

drop policy if exists p_aff_conv_staff on public.affiliate_conversions;
create policy p_aff_conv_staff on public.affiliate_conversions
  for all to authenticated
  using ((select public.is_platform_staff()))
  with check ((select public.is_platform_staff()));

drop policy if exists p_aff_payouts_read on public.affiliate_payouts;
create policy p_aff_payouts_read on public.affiliate_payouts
  for select to authenticated
  using (
    exists (select 1 from public.affiliate_partners p
            where p.id = affiliate_payouts.partner_id and p.user_id = (select auth.uid()))
    or (select public.is_platform_staff())
  );

drop policy if exists p_aff_payouts_staff on public.affiliate_payouts;
create policy p_aff_payouts_staff on public.affiliate_payouts
  for all to authenticated
  using ((select public.is_platform_staff()))
  with check ((select public.is_platform_staff()));

/* Clicks are written by a definer function and read by staff only. A partner
   seeing their own click stream is served by aggregates, not raw rows. */
drop policy if exists p_aff_clicks_staff on public.affiliate_clicks;
create policy p_aff_clicks_staff on public.affiliate_clicks
  for all to authenticated
  using ((select public.is_platform_staff()))
  with check ((select public.is_platform_staff()));

-- --------------------------------------------------- column-level grants ---
-- The whole point: a partner can change where their money is sent, and nothing
-- about how much money there is.

revoke insert, update on public.affiliate_partners from authenticated;
grant select on public.affiliate_partners to authenticated;
grant update (
  payout_method, payout_upi, payout_bank_name, payout_bank_acc,
  payout_bank_ifsc, payout_beneficiary, pan, gstin, updated_at
) on public.affiliate_partners to authenticated;

/* Enrolments, conversions and payouts are only ever written through the
   functions below, which check what the caller is allowed to do. */
revoke insert, update, delete on public.affiliate_enrollments from authenticated;
revoke insert, update, delete on public.affiliate_conversions from authenticated;
revoke insert, update, delete on public.affiliate_payouts     from authenticated;
grant select on public.affiliate_enrollments to authenticated;
grant select on public.affiliate_conversions to authenticated;
grant select on public.affiliate_payouts     to authenticated;
grant select on public.affiliate_offers      to authenticated, anon;
grant select on public.affiliate_balances    to authenticated;

comment on table public.affiliate_partners is
  'One row per member in the affiliate programme. Balances are NOT stored here — see the affiliate_balances view.';
comment on table public.affiliate_conversions is
  'Money ledger. Rows are created by affiliate_capture_payment (trusted, from a successful payment) or by staff. Never from client input.';
comment on view public.affiliate_balances is
  'Derived balances. available_inr is what a partner may actually request.';
