/* ============================================================================
   Monetization: per-cycle billing switches, admin-editable plan fields, and the
   subscriber tier tag (unikbiz PRO / unikbiz MAX).

   Three gaps.

   1. Monthly billing could not be turned off. The admin form exposes a monthly
      PRICE, so the only way to withdraw monthly billing was to blank the price —
      which the pricing page reads as "Custom / contact us", not "yearly only".
      Price and availability are different questions and now have different
      columns.

   2. The plan editor exposed 10 of the table's 19 columns. is_public, badge_text,
      trial_days, grace_period_days, gst_percentage, code and the two Razorpay plan
      ids existed and were editable by nobody — set once by a migration and frozen.

   3. There was no tier tag. Nothing rendered "PRO" or "MAX" beside the brand, and
      nothing could: no field said what a paying plan is called in that position,
      and no single call told a client which plan the signed-in user is actually on.

   ── On the tag being data, not a hardcoded map ───────────────────────────────

   The obvious shortcut is `key === "pro" ? "PRO" : key === "max" ? "MAX" : null`
   in each app. That breaks the moment a plan is renamed or a fourth tier appears,
   and it puts brand decisions in two codebases. The label and its gradient are
   columns, so the admin owns them and web and mobile just render what they are
   given.
   ============================================================================ */

/* ---- 1. Per-cycle availability, separate from price ---------------------- */

alter table public.subscription_plans
  add column if not exists monthly_enabled boolean not null default true,
  add column if not exists yearly_enabled  boolean not null default true;

comment on column public.subscription_plans.monthly_enabled is
  'Offer monthly billing for this plan. Distinct from `monthly` being null, which '
  'means "price on request" — this means "this cycle is not sold".';

/* ---- 2. The subscriber tier tag ----------------------------------------- */

alter table public.subscription_plans
  add column if not exists tier_tag       text,
  add column if not exists tier_tag_from  text,
  add column if not exists tier_tag_to    text;

comment on column public.subscription_plans.tier_tag is
  'Short badge shown beside the wordmark for subscribers on this plan — "PRO", '
  '"MAX". Null means no badge, which is correct for free. Kept separate from '
  'badge_text, which is the marketing flash on the pricing card ("MOST POPULAR").';

/* Seed the two paid tiers to the brand gradients. Guarded on tier_tag being null
   so re-running never overwrites a colour the admin has since changed. */
update public.subscription_plans
   set tier_tag = 'PRO', tier_tag_from = '#2563EB', tier_tag_to = '#7C3AED'
 where key = 'pro' and tier_tag is null;

update public.subscription_plans
   set tier_tag = 'MAX', tier_tag_from = '#F59E0B', tier_tag_to = '#F97316'
 where key = 'max' and tier_tag is null;

/* ---- 3. One call for "what plan am I on, and how is it badged" ---------- */

/**
 * The caller's effective plan.
 *
 * SECURITY DEFINER so it can join subscription_plans (staff-managed) to the
 * caller's own row in user_subscriptions, and so the expiry rule lives in exactly
 * one place. Every client previously would have had to re-derive "active AND not
 * past current_period_end" for itself, and any client that forgot would show a PRO
 * badge to someone whose subscription lapsed.
 *
 * A null current_period_end is treated as open-ended rather than expired — that is
 * how the admin's comp/grant path records a plan with no end date, and reading it
 * as expired would silently strip the badge from every comped account.
 */
create or replace function public.my_plan()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_key  text := 'free';
  v_end  timestamptz;
  v_cyc  text;
  v_plan record;
begin
  if v_uid is null then
    return jsonb_build_object('plan_key', 'free', 'tier_tag', null);
  end if;

  select s.plan_key, s.current_period_end, s.cycle
    into v_key, v_end, v_cyc
    from public.user_subscriptions s
   where s.user_id = v_uid
     -- Every status that entitles the user, not just 'active'. The table's check
     -- constraint allows active | past_due | canceled | comp | trialing, and a first
     -- pass here matched 'active' alone — which would have shown no badge to comped
     -- accounts (the admin grant path writes 'comp') or to anyone on a trial, and
     -- treated both as free. 'canceled' is excluded on purpose: it is the one status
     -- that means access has ended. past_due is kept because the period end below is
     -- what actually decides expiry, so a failed renewal keeps access exactly until
     -- the paid window closes.
     and s.status in ('active', 'comp', 'trialing', 'past_due')
     and (s.current_period_end is null or s.current_period_end > now())
   -- Highest-ranked plan wins if somehow two are active, so a user is never
   -- downgraded by row order.
   order by case s.plan_key when 'max' then 3 when 'pro' then 2 else 1 end desc
   limit 1;

  if v_key is null then v_key := 'free'; end if;

  select key, name, tier_tag, tier_tag_from, tier_tag_to
    into v_plan
    from public.subscription_plans
   where key = v_key
   limit 1;

  return jsonb_build_object(
    'plan_key', v_key,
    'plan_name', coalesce(v_plan.name, initcap(v_key)),
    'cycle', v_cyc,
    'current_period_end', v_end,
    'tier_tag', v_plan.tier_tag,
    'tier_tag_from', v_plan.tier_tag_from,
    'tier_tag_to', v_plan.tier_tag_to
  );
end;
$$;

revoke all on function public.my_plan() from public, anon;
grant execute on function public.my_plan() to authenticated;

/**
 * Public plan catalogue for the pricing page.
 *
 * Exposes only what a visitor needs, and only rows the admin has marked active and
 * public — a `select *` from the client would also hand out the Razorpay plan ids
 * and any draft tier being prepared. Readable without a session because pricing is
 * a public page.
 */
create or replace function public.public_plans()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'key', key,
           'name', name,
           'tagline', tagline,
           'monthly', monthly,
           'yearly', yearly,
           'monthly_enabled', monthly_enabled,
           'yearly_enabled', yearly_enabled,
           'popular', popular,
           'badge_text', badge_text,
           'tier_tag', tier_tag,
           'tier_tag_from', tier_tag_from,
           'tier_tag_to', tier_tag_to,
           'ai_credits', ai_credits,
           'storage', storage,
           'highlights', highlights,
           'trial_days', trial_days,
           'gst_percentage', gst_percentage,
           'sort_order', sort_order
         ) order by sort_order), '[]'::jsonb)
    from public.subscription_plans
   where active and coalesce(is_public, true);
$$;

revoke all on function public.public_plans() from public;
grant execute on function public.public_plans() to anon, authenticated;

create index if not exists user_subscriptions_active_idx
  on public.user_subscriptions (user_id, status);
