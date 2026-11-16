-- 0278 — per-row results from admin_set_memberships, and batch / tier counts.
--
-- The importer and the bulk-update screen need to say WHICH members changed and which
-- had a recomputed end date skipped because it was already past (so they can be told),
-- not just how many. And the Batches & plans screen needs member counts per batch and
-- tier, expiring-soon and expired, in one call instead of thousands of row reads.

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
  changed_ids uuid[] := '{}'; skipped_ids uuid[] := '{}';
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
        n_skipped := n_skipped + 1; skipped_ids := skipped_ids || v_id;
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
    n_changed := n_changed + 1; changed_ids := changed_ids || v_id;
  end loop;

  return jsonb_build_object('rows', n_rows, 'changed', n_changed, 'validity_set', n_validity,
                            'validity_skipped_past', n_skipped, 'missing', n_missing,
                            'changed_ids', to_jsonb(changed_ids), 'skipped_past_ids', to_jsonb(skipped_ids));
end;
$$;

/* Counts for the Batches & plans screen. Staff only (checked inside; execute is
   granted to authenticated because the admin UI calls it with the staff member's session). */
create or replace function public.admin_membership_stats()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not ((select public.has_platform_permission('users.read')) or (select public.has_platform_permission('admin.access'))) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'batches', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id,
               'members', coalesce(c.members, 0),
               'expired', coalesce(c.expired, 0),
               'expiring_30d', coalesce(c.expiring, 0))
             order by b.created_at)
        from public.member_batches b
        left join (
          select batch_id,
                 count(*) as members,
                 count(*) filter (where lms_valid_until < now()) as expired,
                 count(*) filter (where lms_valid_until >= now() and lms_valid_until < now() + interval '30 days') as expiring
            from public.member_memberships where batch_id is not null group by batch_id
        ) c on c.batch_id = b.id
    ), '[]'::jsonb),
    'tiers', coalesce((
      select jsonb_agg(jsonb_build_object('key', t.key, 'members', coalesce(c.members, 0)) order by t.rank)
        from public.membership_tiers t
        left join (select membership_tier, count(*) as members from public.member_memberships group by membership_tier) c
          on c.membership_tier = t.key
    ), '[]'::jsonb),
    'no_batch',   (select count(*) from public.profiles p left join public.member_memberships m on m.user_id = p.id where m.batch_id is null),
    'expired',    (select count(*) from public.member_memberships where lms_valid_until < now()),
    'expiring_30d', (select count(*) from public.member_memberships where lms_valid_until >= now() and lms_valid_until < now() + interval '30 days'),
    -- Members with no row count as General.
    'general_implicit', (select count(*) from public.profiles p where not exists (select 1 from public.member_memberships m where m.user_id = p.id))
  );
end;
$$;

revoke all on function public.admin_set_memberships(jsonb, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_membership_stats() from public, anon;
grant execute on function public.admin_membership_stats() to authenticated;

commit;
