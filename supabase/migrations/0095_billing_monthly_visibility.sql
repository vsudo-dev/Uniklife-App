/* ============================================================================
   One switch that removes monthly billing from every front end.

   WHERE THINGS STOOD

   subscription_plans already carries monthly_enabled and yearly_enabled per plan,
   and pro and max are both already monthly_enabled = false. The web pricing screen
   reads those flags and behaves correctly.

   Two things were missing.

   1. There was no single control. Hiding monthly meant editing every plan, and
      re-enabling it later meant remembering which ones had been changed and which
      had always been off. That is a setting pretending to be data.

   2. The mobile app ignored the flags entirely. mobile/lib/plans.ts is a
      hardcoded array — pro 499/4999, max 799/7999 — so the app showed monthly
      whatever the database said. The prices happen to match today, which is luck:
      the next price change in admin would have left the app quoting the old one.

   WHAT THIS ADDS

   A system_settings row, `billing`, with monthly_visible. public_plans() now
   returns monthly_enabled ANDed with it, so the effective answer arrives already
   computed and no client has to know the rule. Turning it off hides monthly
   everywhere at once; turning it back on restores whatever each plan had set,
   because the per-plan flags are untouched — the global switch masks them, it does
   not overwrite them.

   Defaults to false, which is the state asked for: yearly only.

   WHY IN THE RPC AND NOT IN THE CLIENTS

   public_plans() is SECURITY DEFINER, so it can read system_settings even though
   no client has a read policy for that key. Putting the rule here means the web
   app, the mobile app and anything added later cannot disagree about it, and a new
   surface cannot forget to check. The alternative — every client fetching the
   setting and ANDing it themselves — is three copies of one rule.

   No read policy is added for the `billing` key on purpose. Nothing outside this
   function needs it, and staff already have p_system_settings_staff_write for the
   admin screen.
   ============================================================================ */

/* ---- the setting -------------------------------------------------------- */

insert into public.system_settings (key, value)
values ('billing', jsonb_build_object('monthly_visible', false))
on conflict (key) do nothing;

/* ---- plans answer with the effective flag -------------------------------- */

create or replace function public.public_plans()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with cfg as (
    select coalesce(
             (select (value ->> 'monthly_visible')::boolean
                from public.system_settings where key = 'billing'),
             false
           ) as monthly_visible
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'key', p.key,
           'name', p.name,
           'tagline', p.tagline,
           'monthly', p.monthly,
           'yearly', p.yearly,
           /**
            * The effective answer, not the raw column.
            *
            * A client asking "should I offer monthly?" gets one boolean it can
            * trust. The per-plan flag is preserved underneath, so flipping the
            * global switch back on restores exactly what each plan had.
            */
           'monthly_enabled', p.monthly_enabled and (select monthly_visible from cfg),
           'yearly_enabled', p.yearly_enabled,
           'popular', p.popular,
           'badge_text', p.badge_text,
           'tier_tag', p.tier_tag,
           'tier_tag_from', p.tier_tag_from,
           'tier_tag_to', p.tier_tag_to,
           'ai_credits', p.ai_credits,
           'storage', p.storage,
           'highlights', p.highlights,
           'trial_days', p.trial_days,
           'gst_percentage', p.gst_percentage,
           'sort_order', p.sort_order
         ) order by p.sort_order), '[]'::jsonb)
    from public.subscription_plans p
   where p.active and coalesce(p.is_public, true);
$$;

/* ---- staff-only read of the switch, for the admin screen ---------------- */

/**
 * The admin monetization screen needs to render the toggle's current state, and it
 * reads system_settings as the signed-in staff user rather than through an RPC.
 * p_system_settings_staff_write is FOR ALL and so already covers SELECT for staff;
 * this adds nothing for anyone else. Stated explicitly here only because the other
 * keys each have their own read policy and the absence of one for `billing` would
 * otherwise look like an oversight.
 */
