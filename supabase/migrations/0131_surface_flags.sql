-- ============================================================================
-- 0131 — Surface flags: whole sections become switchable, and product posting
--        stops being on by default.
--
-- Until now the flag registry only described things a *plan* buys — how many
-- posts, how much storage, whether AI is included. Whole surfaces (the products
-- tab, the requirements tab, the learning section) had no flag at all, so the
-- only way to take one off the platform was a deploy.
--
-- Four new keys fix that. Three are surfaces — turn one off and the tab, the
-- nav row and the route stop existing for everyone. The fourth, `product.create`,
-- is the write side of the products surface, and it ships OFF: product posting
-- is not ready to be put in front of members yet, so the Create menu, the
-- workspace and the home page must not offer it until an admin says so.
--
-- Why the kill-switch rather than the plan matrix carries the default:
--   `resolve_user_access` ANDs `plan_entitlements.enabled` with
--   `platform_features.global_enabled`. Seeding every plan as enabled and the
--   kill-switch as off makes the Feature flags tab a single, honest switch —
--   flip it and product posting appears for Free, Pro and Max at once, which is
--   what "enable it here and then show it" has to mean. The plan matrix stays
--   available for later, when posting is good enough to price.
-- ============================================================================

/* ---- 1. The registry rows ------------------------------------------------ */

insert into public.platform_features
  (feature_key, name, description, category, global_enabled, is_metered, limit_unit, sort_order)
values
  ('surface.products',     'Marketplace — products',
   'The Products tab in the marketplace, product pages and every product rail. Off hides them platform-wide.',
   'surfaces', true,  false, null, 60),
  ('surface.requirements', 'Requirements (RFQ)',
   'The Requirements tab, requirement pages and the requirement composer. Off hides them platform-wide.',
   'surfaces', true,  false, null, 61),
  ('surface.learning',     'Learning (LMS)',
   'The Learning section — courses, lessons and the Learn nav group. Off hides them platform-wide.',
   'surfaces', true,  false, null, 62),
  ('product.create',       'Product posting',
   'Adding products to a catalogue — the Create menu tile, the workspace card and the home-page prompt. Off by default.',
   'surfaces', false, false, null, 63)
on conflict (feature_key) do nothing;

/* ---- 2. Plan matrix -------------------------------------------------------
   A surface is not a plan perk, so every plan gets every one of these. What
   decides whether a member sees them is the kill-switch above, which is the
   single control this change is for.
-------------------------------------------------------------------------- */

insert into public.plan_entitlements (plan_key, feature_key, enabled, limit_value, limit_unit)
select p.plan_key, f.feature_key, true, null, null
from (values ('free'), ('pro'), ('max')) as p(plan_key)
cross join (values
  ('surface.products'), ('surface.requirements'), ('surface.learning'), ('product.create')
) as f(feature_key)
on conflict (plan_key, feature_key) do nothing;

/* ---- 3. Enforce product posting on the server ------------------------------
   Hiding the button is a courtesy; the flag has to hold at the table too, or an
   old app build — or a curl — still writes products while posting is switched
   off.

   This deliberately does NOT go through `consume_entitlement`. That path honours
   the platform enforcement mode, and the platform sits in `warn`, where a denial
   is recorded and the write still succeeds. That is the right behaviour for a
   quota: nobody should lose work because they hit the eleventh post of the
   month. It is the wrong behaviour for a switch whose entire purpose is that the
   feature is not available, so this one raises on its own terms. The metered
   catalogue count below is untouched and still obeys the mode.
-------------------------------------------------------------------------- */

create or replace function public.product_posting_enabled(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (public.resolve_user_access(p_user_id) #>> '{entitlements,product.create,enabled}')::boolean,
    false
  );
$$;

grant execute on function public.product_posting_enabled(uuid) to anon, authenticated;

create or replace function public.tg_entitle_product()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  select owner_id into v_owner from public.businesses where id = new.business_id;

  -- Same two exemptions `consume_entitlement` grants: imports and webhooks run
  -- as service_role and must not be stopped by a member-facing switch, and staff
  -- need to be able to try the feature before turning it on for everyone.
  if (select auth.role()) <> 'service_role'
     and not public.is_platform_staff()
     and not public.product_posting_enabled(v_owner) then
    raise exception 'Product posting is switched off'
      using errcode = '42501',
            hint = 'feature_unavailable',
            detail = '{"feature":"product.create","reason":"not_in_plan"}';
  end if;

  perform public.consume_entitlement('business.catalogue', 1, v_owner);
  return new;
end; $$;
