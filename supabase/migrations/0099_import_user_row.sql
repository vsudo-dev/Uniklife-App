-- One imported user, in one transaction.
--
-- An imported row is five writes: fill in the profile, create the business page,
-- reserve a business slot, grant the plan, and join the district community. Done as
-- five round trips from the edge function, a failure part-way through leaves a user
-- with a profile and no business, or a business and no plan — and with 10,000 rows,
-- "some of them are half-imported and I don't know which" is the worst outcome
-- available. A single plpgsql function is one transaction: all of it or none of it.
--
-- Creating the auth user cannot be in here — that is the admin API's job — so the
-- caller creates the user first and passes the id. If this function then fails, the
-- caller records the row as failed and the account exists with a bare profile, which
-- a re-run of the same file will complete.
--
-- Idempotent by design, because a 10,000-row import WILL be re-run: matching on
-- (owner, name) for the business, on user_id for the subscription, and on
-- (community, user) for membership. Re-importing the same file updates rather than
-- duplicating.

create or replace function public.p_import_user_row(
  p_user_id       uuid,
  p_name          text,
  p_phone         text,
  p_business_name text,
  p_business_type text,
  p_city          text,
  p_district      text,
  p_plan          text,
  p_plan_months   integer default 12,
  p_join_district boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name        text := nullif(btrim(coalesce(p_name, '')), '');
  v_phone       text := nullif(btrim(coalesce(p_phone, '')), '');
  v_type        text := nullif(btrim(coalesce(p_business_type, '')), '');
  v_city        text := nullif(btrim(coalesce(p_city, '')), '');
  v_district    text := nullif(btrim(coalesce(p_district, '')), '');
  v_plan        text := lower(nullif(btrim(coalesce(p_plan, '')), ''));
  -- Blank business name falls back to the person's: normal for a sole proprietor,
  -- and better than inventing "Ravi Kumar Wholesale" on a public directory page.
  v_biz_name    text := coalesce(nullif(btrim(coalesce(p_business_name, '')), ''), v_name);
  v_biz_id      uuid;
  v_slug        text;
  v_community   uuid;
  v_joined      boolean := false;
  v_plan_until  timestamptz;
  v_email       text;
begin
  if p_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'missing user id');
  end if;
  if v_name is null then
    return jsonb_build_object('ok', false, 'error', 'name is required');
  end if;

  -- Unknown plan words are rejected rather than silently downgraded to free: a
  -- spreadsheet typo of "prro" across 400 rows should be reported, not absorbed.
  if v_plan is null or v_plan in ('free', '-', 'none') then
    v_plan := 'free';
  elsif v_plan not in ('pro', 'max') then
    return jsonb_build_object('ok', false, 'error', format('unknown plan "%s" (expected free, pro or max)', p_plan));
  end if;

  select email into v_email from auth.users where id = p_user_id;

  /* ---------------------------- the profile ----------------------------- */
  -- The row itself already exists: the on_auth_user_created trigger made it with a
  -- unique handle and the display name. This fills in what the import knows.
  update public.profiles
     set name       = v_name,
         phone      = coalesce(v_phone, phone),
         city       = coalesce(v_city, city),
         district   = coalesce(v_district, district),
         company    = coalesce(v_biz_name, company),
         industry   = coalesce(v_type, industry),
         updated_at = now()
   where id = p_user_id;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'profile row missing for user');
  end if;

  /* --------------------------- the business ----------------------------- */
  -- Which business this row refers to.
  --
  -- Matching on the NAME was wrong: re-importing a sheet with a corrected business
  -- name created a second business rather than renaming the first, which is precisely
  -- what re-importing a corrected sheet is for. So identity comes from the profile's
  -- active business, falling back to a name match (for a business the user made
  -- themselves before the import), and only then creating one.
  select b.id into v_biz_id
    from public.profiles p
    join public.businesses b
      on b.id = p.active_business_id
     and b.owner_id = p_user_id
     and b.deleted_at is null
   where p.id = p_user_id;

  if v_biz_id is null then
    select id into v_biz_id
      from public.businesses
     where owner_id = p_user_id
       and lower(btrim(name)) = lower(btrim(v_biz_name))
       and deleted_at is null
     limit 1;
  end if;

  if v_biz_id is null then
    v_slug := public.generate_unique_business_slug(v_biz_name);
    insert into public.businesses (
      owner_id, created_by, name, slug, category, business_type,
      city, district, phone, email, plan_key, status, published
    ) values (
      p_user_id, p_user_id, v_biz_name, v_slug, v_type, v_type,
      v_city, v_district, v_phone, v_email, v_plan, 'active',
      -- Published, because an unpublished directory of 10,000 businesses helps
      -- nobody — the point of the import is that they are findable.
      true
    )
    returning id into v_biz_id;
  else
    update public.businesses
       set name          = v_biz_name,
           business_type = coalesce(v_type, business_type),
           category      = coalesce(v_type, category),
           city          = coalesce(v_city, city),
           district      = coalesce(v_district, district),
           phone         = coalesce(v_phone, phone),
           plan_key      = v_plan,
           updated_at    = now(),
           updated_by    = p_user_id
     where id = v_biz_id;
    -- The slug is deliberately NOT regenerated on rename: it is in URLs that may
    -- already be shared, and breaking those to match a corrected name is the worse
    -- trade. Renaming from the business's own settings page is the path that
    -- re-slugs, where the owner can see the consequence.
  end if;

  -- The imported business is the one they land on when they first sign in.
  update public.profiles
     set active_business_id = coalesce(active_business_id, v_biz_id)
   where id = p_user_id;

  /* ------------------------------ the plan ------------------------------ */
  if v_plan = 'free' then
    -- Nothing to grant. An existing paid subscription is deliberately left alone:
    -- a spreadsheet saying "free" must not cancel a plan somebody paid for.
    null;
  else
    v_plan_until := case
      when coalesce(p_plan_months, 0) > 0 then now() + make_interval(months => p_plan_months)
      else null
    end;

    -- source = 'import' is what marks this as a plan nobody paid for. Checkout reads
    -- it and refuses to credit it against an upgrade — otherwise a free Pro grant
    -- would discount a real Max purchase by ₹4,999.
    insert into public.user_subscriptions (
      user_id, plan_key, cycle, status, source, current_period_end, updated_at
    ) values (
      p_user_id, v_plan, 'yearly', 'active', 'import', v_plan_until, now()
    )
    on conflict (user_id) do update
      set plan_key           = excluded.plan_key,
          cycle              = excluded.cycle,
          status             = excluded.status,
          source             = excluded.source,
          current_period_end = excluded.current_period_end,
          updated_at         = now()
      -- Never downgrade or shorten a subscription that was actually bought.
      where public.user_subscriptions.source is distinct from 'checkout';

    update public.businesses
       set plan_key = v_plan, plan_valid_until = v_plan_until
     where id = v_biz_id;
  end if;

  /* ----------------------- the district community ----------------------- */
  if p_join_district and v_district is not null then
    select id into v_community
      from public.communities
     where district is not null
       and lower(btrim(district)) = lower(v_district)
       and deleted_at is null
       and verified
     limit 1;

    if v_community is not null then
      insert into public.community_members (community_id, user_id, role)
      values (v_community, p_user_id, 'member')
      on conflict (community_id, user_id) do nothing;

      -- Only count a join that actually happened, so a re-import does not inflate
      -- member_count by 10,000.
      if found then
        v_joined := true;
        update public.communities
           set member_count = coalesce(member_count, 0) + 1,
               updated_at = now()
         where id = v_community;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'business_id', v_biz_id,
    'plan', v_plan,
    'community_id', v_community,
    'joined_community', v_joined,
    -- Null community with a district set means the admin has not created that
    -- district's community yet; the caller reports it so it can be fixed.
    'district_unmatched', (v_district is not null and v_community is null and p_join_district)
  );
end;
$$;

-- Server only. This writes subscriptions and publishes business pages; a client that
-- could call it could grant itself Max.
revoke all on function public.p_import_user_row(uuid, text, text, text, text, text, text, text, integer, boolean) from public;
revoke all on function public.p_import_user_row(uuid, text, text, text, text, text, text, text, integer, boolean) from anon, authenticated;
grant execute on function public.p_import_user_row(uuid, text, text, text, text, text, text, text, integer, boolean) to service_role;
