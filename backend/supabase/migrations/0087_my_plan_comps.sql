/* ============================================================================
   my_plan(): also honour complimentary memberships.

   0086 read user_subscriptions only. But paid access has a second source — the
   admin's comp grant writes complimentary_memberships, keyed by user_id OR by
   email for people invited before they signed up — and there is an active row in it
   right now. So my_plan() would have reported that account as free and shown it no
   badge, while the mobile app's own loadUserSubscription() (which does check comps)
   said Pro. Two answers to "what plan am I on" is exactly what this function exists
   to prevent.

   Highest tier wins across both sources rather than first-match, so a user with a
   lapsed paid row and a live comp is not downgraded by row order.
   ============================================================================ */

create or replace function public.my_plan()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
  v_key   text := 'free';
  v_end   timestamptz;
  v_cyc   text;
  v_plan  record;
begin
  if v_uid is null then
    return jsonb_build_object('plan_key', 'free', 'tier_tag', null);
  end if;

  -- Comps can be granted to an email before the account exists, so the lookup
  -- below needs both identifiers. Readable here only because this is a definer
  -- function; clients never see auth.users.
  select lower(u.email) into v_email from auth.users u where u.id = v_uid;

  with candidates as (
    select s.plan_key, s.current_period_end, s.cycle
      from public.user_subscriptions s
     where s.user_id = v_uid
       -- Entitled statuses. 'canceled' is the only one that means access ended;
       -- past_due keeps access until the paid period actually closes.
       and s.status in ('active', 'comp', 'trialing', 'past_due')
       and (s.current_period_end is null or s.current_period_end > now())
    union all
    select c.plan_key, c.expires_at, null::text
      from public.complimentary_memberships c
     where c.active
       and (c.user_id = v_uid or (v_email is not null and lower(c.email) = v_email))
       and (c.starts_at is null or c.starts_at <= now())
       and (c.expires_at is null or c.expires_at > now())
  )
  select plan_key, current_period_end, cycle
    into v_key, v_end, v_cyc
    from candidates
   order by case plan_key when 'max' then 3 when 'pro' then 2 else 1 end desc,
            -- Among equal tiers prefer the one that lasts longest; nulls are
            -- open-ended and therefore best.
            current_period_end desc nulls first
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

create index if not exists comp_memberships_lookup_idx
  on public.complimentary_memberships (active, user_id);
create index if not exists comp_memberships_email_idx
  on public.complimentary_memberships (active, email);
