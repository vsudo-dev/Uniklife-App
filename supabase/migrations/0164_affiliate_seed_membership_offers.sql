-- ============================================================================
--  0164 — Seed the affiliate programme with offers that actually exist
--
--  0161 seeded six invented products: an "MSME Export & Global Trade Blueprint"
--  at ₹2,999, a ₹35,000 cohort, a ₹2,499 summit. None of them exist. A partner
--  portal listing things nobody can buy is worse than an empty one, because the
--  partner shares the link before discovering that.
--
--  So this seeds from `subscription_plans`, which is the only thing this
--  platform genuinely sells today: real keys, real prices, and a commission
--  that is computed from the payment row rather than from a number typed here.
--
--  Courses and events are deliberately NOT seeded. Both exist on the platform
--  but every one of them is currently free, so there is no sale to take a
--  commission from. When they are priced, staff add the offer — and the admin
--  console can point it at the real course or event row.
--
--  20% on memberships, paid across 12 months, matches where the market has
--  settled for subscription products (docs/AFFILIATE_MARKET_RESEARCH.md).
--  Applications are required: a membership is the platform's own revenue, and
--  who is allowed to sell it is worth a decision rather than a default.
-- ============================================================================

insert into public.affiliate_offers (
  slug, title, summary, kind, plan_key, price_inr,
  commission_kind, commission_value, recurring_months, cookie_days, hold_days,
  landing_path, requires_application, badge_label,
  swipe_headline, swipe_body, sort_order, active
)
select
  'membership-' || p.key,
  p.name || ' membership',
  coalesce(p.tagline, 'Uniklife ' || p.name),
  'membership',
  p.key,
  p.monthly,
  'percent',
  20.00,
  12,
  60,
  30,
  '/pricing?plan=' || p.key,
  true,
  '20% for 12 months',
  'Get found by verified buyers on Uniklife ' || p.name,
  'I use Uniklife to keep my business profile, catalogue and enquiries in one place. '
    || 'Join on ' || p.name || ' with my link.',
  coalesce(p.sort_order, 0),
  true
from public.subscription_plans p
where p.active is true
  and coalesce(p.monthly, 0) > 0      -- free and quote-only plans earn nothing
  and p.key <> 'enterprise'           -- priced by conversation, not by link
on conflict (slug) do nothing;

-- The platform itself: a plain member referral, for partners who would rather
-- point at Uniklife than at one plan. Flat, because what the person eventually
-- buys is unknown at the time the link is shared.
insert into public.affiliate_offers (
  slug, title, summary, kind, price_inr,
  commission_kind, commission_value, recurring_months, cookie_days, hold_days,
  landing_path, requires_application, badge_label,
  swipe_headline, swipe_body, sort_order, active
) values (
  'platform-uniklife',
  'Invite a business to Uniklife',
  'For any paid plan a business you introduced takes up.',
  'platform',
  0,
  'percent',
  15.00,
  12,
  60,
  30,
  '/',
  false,                              -- open to every approved partner
  '15% for 12 months',
  'Put your business where buyers are already looking',
  'Uniklife is where verified Indian businesses list, get found by trade and district, and talk to buyers directly.',
  99,
  true
)
on conflict (slug) do nothing;
