-- 0277 — safe re-import of existing members, and a "months" validity option.
--
-- TWO DATA-LOSS BUGS in re-importing a sheet over members who already exist (found
-- while adding batches / membership tiers; the importer's own comments promised
-- the opposite):
--   1. p_import_user_row renamed an existing member's BUSINESS (and profiles.company)
--      to the person's own name whenever the business-name cell was blank, because a
--      blank fell back to the person's name for every row, not just brand-new ones.
--   2. (edge function, fixed alongside) a blank LEVEL cell wrote BOSS over an existing
--      member's level.
-- Rule now, for members that already exist: a blank cell keeps what is stored; a cell
-- with a value replaces it. Brand-new members still default as before.
--
-- Also: the businesses.plan_key was reset to 'free' on every import row, undoing any
-- legacy key; it is now only written when the row actually names a plan.
--
-- And admin_set_memberships (0276) learns "months": N months from a date.

begin;

create or replace function public.admin_set_memberships(p_rows jsonb, p_actor uuid, p_opts jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
  v_id uuid;
  cur public.member_memberships%rowtype;
  had boolean;
  new_batch uuid;
  new_tier text;
  new_until timestamptz;
  new_source text;
  changed boolean;
  want_recompute boolean;
  v_from date;
  v_calc timestamptz;
  n_rows int := 0; n_changed int := 0; n_validity int := 0; n_skipped int := 0; n_missing int := 0;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    return jsonb_build_object('rows', 0, 'changed', 0);
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    v_id := nullif(r->>'id', '')::uuid;
    if v_id is null or not exists (select 1 from public.profiles where id = v_id) then
      n_missing := n_missing + 1; continue;
    end if;
    n_rows := n_rows + 1;

    select * into cur from public.member_memberships where user_id = v_id;
    had := found;
    new_batch := case when r ? 'batch_id' then nullif(r->>'batch_id', '')::uuid else cur.batch_id end;
    new_tier  := case when r ? 'tier' and nullif(r->>'tier', '') is not null then r->>'tier' else coalesce(cur.membership_tier, 'general') end;
    new_until := cur.lms_valid_until;
    new_source := cur.validity_source;
    changed := false;

    if new_batch is distinct from cur.batch_id or new_tier is distinct from coalesce(cur.membership_tier, 'general') then
      changed := true;
    end if;

    want_recompute := coalesce((r->>'recompute')::boolean, false)
      or (coalesce((p_opts->>'recompute_on_change')::boolean, false)
          and (new_batch is distinct from cur.batch_id or new_tier is distinct from coalesce(cur.membership_tier, 'general')));

    if r ? 'valid_until' and nullif(r->>'valid_until', '') is not null then
      new_until := (r->>'valid_until')::timestamptz; new_source := coalesce(nullif(r->>'source', ''), 'manual');
      n_validity := n_validity + 1;
    elsif nullif(r->>'months', '') is not null then
      -- "N months from <from or today>" — the length a sheet or a form states directly.
      if (r->>'months')::int not between 1 and 120 then raise exception 'months must be 1-120'; end if;
      new_until := public.end_of_day_ist((coalesce(nullif(r->>'from', '')::date, current_date) + make_interval(months => (r->>'months')::int))::date);
      new_source := coalesce(nullif(r->>'source', ''), 'manual');
      n_validity := n_validity + 1;
    elsif coalesce((r->>'clear_validity')::boolean, false) then
      new_until := null; new_source := 'manual'; n_validity := n_validity + 1;
    elsif want_recompute then
      v_from := coalesce(nullif(r->>'from', '')::date, current_date);
      v_calc := public.compute_lms_valid_until(new_batch, new_tier, v_from);
      if v_calc is null then
        null; -- neither batch nor tier carries a length: leave the current date alone
      elsif v_calc < now() then
        n_skipped := n_skipped + 1;
      else
        new_until := v_calc;
        new_source := case when new_batch is not null and exists (select 1 from public.membership_tiers where key = new_tier and validity_months is not null) then 'batch+tier'
                           when new_batch is not null then 'batch' else 'tier' end;
        n_validity := n_validity + 1;
      end if;
    end if;

    if new_until is distinct from cur.lms_valid_until then changed := true; end if;
    if not changed then continue; end if;

    insert into public.member_memberships as m (user_id, batch_id, membership_tier, lms_valid_until, validity_source, updated_by, updated_at)
    values (v_id, new_batch, new_tier, new_until, new_source, p_actor, now())
    on conflict (user_id) do update
      set batch_id = excluded.batch_id, membership_tier = excluded.membership_tier,
          lms_valid_until = excluded.lms_valid_until, validity_source = excluded.validity_source,
          updated_by = excluded.updated_by, updated_at = now();
    n_changed := n_changed + 1;
  end loop;

  return jsonb_build_object('rows', n_rows, 'changed', n_changed, 'validity_set', n_validity,
                            'validity_skipped_past', n_skipped, 'missing', n_missing);
end;
$$;

create or replace function public.p_import_user_row(p_user_id uuid, p_name text, p_phone text, p_business_name text, p_business_type text, p_city text, p_district text, p_plan text, p_plan_months integer default 12, p_join_district boolean default true)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_name        text := nullif(btrim(coalesce(p_name, '')), '');
  v_phone       text := nullif(btrim(coalesce(p_phone, '')), '');
  v_type        text := nullif(btrim(coalesce(p_business_type, '')), '');
  v_city        text := nullif(btrim(coalesce(p_city, '')), '');
  v_district    text := nullif(btrim(coalesce(p_district, '')), '');
  v_plan        text := lower(nullif(btrim(coalesce(p_plan, '')), ''));
  -- What the sheet actually said about the business name. Blank stays blank here: for a
  -- member who already has a business it means "leave it", not "call it the person's name".
  v_biz_given   text := nullif(btrim(coalesce(p_business_name, '')), '');
  -- Only a NEW business with no name given falls back to the person's (a sole proprietor).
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

  if v_plan is null or v_plan in ('free', '-', 'none') then
    v_plan := 'free';
  elsif v_plan not in ('pro', 'max') then
    return jsonb_build_object('ok', false, 'error', format('unknown plan "%s" (expected free, pro or max)', p_plan));
  end if;

  select email into v_email from auth.users where id = p_user_id;

  update public.profiles
     set name       = v_name,
         phone      = coalesce(v_phone, phone),
         city       = coalesce(v_city, city),
         district   = coalesce(v_district, district),
         -- keep an existing company; a member with none gets the business name, else their name
         company    = coalesce(v_biz_given, company, v_name),
         industry   = coalesce(v_type, industry),
         updated_at = now()
   where id = p_user_id;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'profile row missing for user');
  end if;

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
      v_city, v_district, v_phone, v_email, v_plan, 'active', true
    )
    returning id into v_biz_id;
  else
    update public.businesses
       set name          = coalesce(v_biz_given, name),
           business_type = coalesce(v_type, business_type),
           category      = coalesce(v_type, category),
           city          = coalesce(v_city, city),
           district      = coalesce(v_district, district),
           phone         = coalesce(v_phone, phone),
           plan_key      = case when v_plan <> 'free' then v_plan else plan_key end,
           updated_at    = now(),
           updated_by    = p_user_id
     where id = v_biz_id;
  end if;

  update public.profiles
     set active_business_id = coalesce(active_business_id, v_biz_id)
   where id = p_user_id;

  if v_plan = 'free' then
    null;
  else
    v_plan_until := case
      when coalesce(p_plan_months, 0) > 0 then now() + make_interval(months => p_plan_months)
      else null
    end;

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
      where public.user_subscriptions.source is distinct from 'checkout';

    update public.businesses
       set plan_key = v_plan, plan_valid_until = v_plan_until
     where id = v_biz_id;
  end if;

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
    'district_unmatched', (v_district is not null and v_community is null and p_join_district)
  );
end;
$$;

revoke all on function public.p_import_user_row(uuid, text, text, text, text, text, text, text, integer, boolean) from public, anon, authenticated;
revoke all on function public.admin_set_memberships(jsonb, uuid, jsonb) from public, anon, authenticated;

commit;
