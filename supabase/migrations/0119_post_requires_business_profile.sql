-- ============================================================================
--  0119_post_requires_business_profile.sql
--  A complete business profile is the price of posting.
--
--  The feed is the platform's front page. A post from an account with no
--  category, no city and no description gives a reader nothing to act on —
--  they cannot tell whether the person sells what they need or trades where
--  they trade. Requiring the profile first is what makes the feed worth
--  reading, and it converts a one-time chore into the moment somebody actually
--  does it.
--
--  ENFORCED HERE, NOT IN THE UI. A modal is a courtesy: it explains what is
--  missing and links to the form. This trigger is the rule, and it holds for
--  the API, the mobile app, a stale browser tab, and anything written later.
--
--  WHAT COUNTS AS COMPLETE is one definition (`business_profile_status`), read
--  by the trigger and by both clients, so the modal can never list different
--  requirements from the ones actually enforced.
--
--  Deliberately NOT required: GSTIN (not every MSME is registered, and demanding
--  it would exclude exactly the smallest businesses this platform is for),
--  district (many rows only carry a city), and phone (a public number is a
--  choice, not a completeness bar).
--
--  THE POLICY IS DATA, NOT CODE. `system_settings.post_gate` holds the switch
--  and the required-field list, because this rule decides who may speak on the
--  platform and that call belongs to whoever runs it, at the speed of a
--  settings change rather than a deploy.
--
--  Measured before shipping, against live data: 21 members, 3 with a business,
--  4 businesses of which 3 have no logo. With every field required, exactly one
--  member can post. That is the intended shape of a hard gate, but it is a
--  decision to make with the number in view — hence the lever below.
--
--    -- stop requiring a logo
--    update public.system_settings
--       set value = jsonb_set(value, '{require}', '["business","category","location","about"]')
--     where key = 'post_gate';
--
--    -- turn the gate off entirely
--    update public.system_settings
--       set value = jsonb_set(value, '{enabled}', 'false') where key = 'post_gate';
-- ============================================================================

insert into public.system_settings (key, value)
values (
  'post_gate',
  jsonb_build_object(
    'enabled', true,
    'require', jsonb_build_array('business', 'category', 'location', 'about', 'logo'),
    'min_about_chars', 40
  )
)
on conflict (key) do nothing;

/**
 * Is this member's business profile complete enough to post?
 *
 * Returns the verdict AND the specific gaps, so the interface can name them
 * instead of saying "incomplete". `missing` is stable machine keys; the label
 * for each lives in the clients, next to the field it points at.
 *
 * Scoped: a member may ask about themselves. Platform staff may ask about
 * anyone (support answering "why can't this member post"). Nobody else.
 */
create or replace function public.business_profile_status(p_user uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user    uuid := coalesce(p_user, auth.uid());
  v_biz     record;
  v_missing text[] := '{}';
  v_staff   boolean := false;
  v_policy  jsonb;
  v_require text[];
  v_min_about integer;
begin
  select value into v_policy from public.system_settings where key = 'post_gate';
  v_require := coalesce(
    (select array_agg(value) from jsonb_array_elements_text(v_policy->'require') as value),
    array['business', 'category', 'location', 'about', 'logo']
  );
  v_min_about := coalesce((v_policy->>'min_about_chars')::integer, 40);

  if v_user is null then
    return jsonb_build_object('complete', false, 'missing', to_jsonb(array['auth']), 'has_business', false);
  end if;

  if v_user <> coalesce(auth.uid(), v_user) then
    select exists (
      select 1 from public.platform_staff ps
      where ps.user_id = auth.uid() and coalesce(ps.status, 'active') = 'active'
    ) into v_staff;
    if not v_staff then
      return jsonb_build_object('complete', false, 'missing', to_jsonb(array['forbidden']), 'has_business', false);
    end if;
  end if;

  /* The business they post as: their active one when set, else the first they
     own or manage. Matches how the composer picks a byline. */
  select b.id, b.name, b.slug, b.category, b.industry, b.city, b.district,
         b.blurb, b.logo_url
    into v_biz
  from public.businesses b
  left join public.business_members bm
         on bm.business_id = b.id and bm.user_id = v_user and bm.status = 'active'
  left join public.profiles p on p.id = v_user
  where b.deleted_at is null
    and (b.owner_id = v_user or bm.user_id = v_user)
  order by (b.id = p.active_business_id) desc, b.created_at
  limit 1;

  if v_biz.id is null then
    return jsonb_build_object(
      'complete', not ('business' = any(v_require)),
      'has_business', false,
      'missing', case when 'business' = any(v_require) then to_jsonb(array['business']) else '[]'::jsonb end,
      'filled', 0,
      'total', array_length(v_require, 1)
    );
  end if;

  if coalesce(btrim(v_biz.name), '') = '' then
    v_missing := v_missing || 'name'::text;
  end if;
  if 'category' = any(v_require)
     and coalesce(btrim(v_biz.category), '') = ''
     and coalesce(btrim(v_biz.industry), '') = '' then
    v_missing := v_missing || 'category'::text;
  end if;
  if 'location' = any(v_require)
     and coalesce(btrim(v_biz.city), '') = ''
     and coalesce(btrim(v_biz.district), '') = '' then
    v_missing := v_missing || 'location'::text;
  end if;
  -- Long enough to actually say something. A three-word blurb is a blank field
  -- with extra steps.
  if 'about' = any(v_require)
     and length(coalesce(btrim(v_biz.blurb), '')) < v_min_about then
    v_missing := v_missing || 'about'::text;
  end if;
  if 'logo' = any(v_require) and coalesce(btrim(v_biz.logo_url), '') = '' then
    v_missing := v_missing || 'logo'::text;
  end if;

  return jsonb_build_object(
    'complete', array_length(v_missing, 1) is null,
    'has_business', true,
    'business_id', v_biz.id,
    'business_name', v_biz.name,
    'business_slug', v_biz.slug,
    'missing', to_jsonb(v_missing),
    'filled', array_length(v_require, 1) - coalesce(array_length(v_missing, 1), 0),
    'total', array_length(v_require, 1)
  );
end;
$$;

comment on function public.business_profile_status(uuid) is
  'Whether a member''s business profile is complete enough to post, and exactly which fields are missing.';

revoke all on function public.business_profile_status(uuid) from public, anon;
grant execute on function public.business_profile_status(uuid) to authenticated, service_role;

/**
 * The rule itself.
 *
 * Raises with a recognisable prefix so clients can tell "finish your profile"
 * apart from a genuine failure and open the right dialog instead of a red
 * toast reading "new row violates…".
 *
 * Staff are exempt: platform announcements are posted from accounts that have
 * no business, and blocking those would be an own goal.
 */
create or replace function public.enforce_business_profile_on_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status jsonb;
  v_missing text;
begin
  -- Service-role writes (imports, migrations, admin tooling) are not people
  -- filling in a form; they carry their own accountability.
  if auth.uid() is null then
    return new;
  end if;

  if not coalesce(
    (select (value->>'enabled')::boolean from public.system_settings where key = 'post_gate'),
    true
  ) then
    return new;
  end if;

  if exists (
    select 1 from public.platform_staff ps
    where ps.user_id = auth.uid() and coalesce(ps.status, 'active') = 'active'
  ) then
    return new;
  end if;

  v_status := public.business_profile_status(new.author_id);

  if coalesce((v_status->>'complete')::boolean, false) then
    return new;
  end if;

  select string_agg(value::text, ',') into v_missing
  from jsonb_array_elements_text(coalesce(v_status->'missing', '[]'::jsonb)) as value;

  raise exception 'BUSINESS_PROFILE_INCOMPLETE: %', coalesce(v_missing, 'business')
    using errcode = 'P0001',
          hint = 'Complete your business profile before posting.';
end;
$$;

drop trigger if exists trg_posts_require_business_profile on public.posts;
create trigger trg_posts_require_business_profile
  before insert on public.posts
  for each row
  execute function public.enforce_business_profile_on_post();
