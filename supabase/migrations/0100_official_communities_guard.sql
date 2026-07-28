-- Only staff can make a community official, or claim a district for one.
--
-- The `verified` flag added in 0098 is what users see as "Official", and the write
-- policy on communities is:
--
--     p_comm_write  FOR ALL  using (owner_id = auth.uid())  with check (same)
--
-- which authorises the ROW but says nothing about the COLUMNS. Any signed-in user
-- could therefore insert a community with verified = true and wear the Official badge,
-- or set district = 'Ernakulam' and become the community every imported user in that
-- district gets tagged into. The unique index stops the second claimant, not the
-- first — so a race to claim a district was winnable by anyone.
--
-- Checking this in the admin UI would be pointless: the web app, the Expo app and the
-- public api-gateway all write to this table with the user's own JWT. The only place
-- that covers every writer is the database.
--
-- Two halves: staff need a policy that lets them touch communities they do not own,
-- and everyone else needs the two privileged columns pinned no matter what they send.

/* --------------------------- staff can moderate -------------------------- */

drop policy if exists p_comm_staff on public.communities;
create policy p_comm_staff on public.communities
  for all
  using ((select is_platform_staff()))
  with check ((select is_platform_staff()));

/* ------------------------- non-staff cannot forge ------------------------ */

create or replace function public.guard_community_official()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  -- auth.uid() is null for the service role and inside SECURITY DEFINER server code,
  -- which is how the importer and admin edge functions reach this table.
  v_privileged boolean := (auth.uid() is null) or coalesce(public.is_platform_staff(), false);
begin
  if v_privileged then
    -- Keep verified_at/by honest even for staff: a flag set without a timestamp makes
    -- "when did this become official" unanswerable.
    if new.verified and (tg_op = 'INSERT' or not coalesce(old.verified, false)) then
      new.verified_at := coalesce(new.verified_at, now());
      new.verified_by := coalesce(new.verified_by, auth.uid());
    elsif not new.verified then
      new.verified_at := null;
      new.verified_by := null;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- A community someone creates for themselves is never official and never owns a
    -- district. Silently pinned rather than rejected: a normal create with these
    -- columns absent must not start failing.
    new.verified := false;
    new.verified_at := null;
    new.verified_by := null;
    new.district := null;
  else
    -- On update, whatever staff decided stands; the owner cannot move it.
    new.verified := old.verified;
    new.verified_at := old.verified_at;
    new.verified_by := old.verified_by;
    new.district := old.district;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_community_official_guard on public.communities;
create trigger trg_community_official_guard
  before insert or update on public.communities
  for each row execute function public.guard_community_official();

/* ------------------- one call for the admin verify toggle ---------------- */

-- The admin screen had a "Verify" button that showed a toast and wrote nothing. This
-- is what it should have been calling. Kept as an RPC rather than a direct update so
-- the audit trail and the district collision check live in one place.
create or replace function public.p_community_set_official(
  p_id       uuid,
  p_verified boolean,
  p_district text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_district text := nullif(btrim(coalesce(p_district, '')), '');
  v_clash    uuid;
  v_name     text;
begin
  if not coalesce(public.is_platform_staff(), false) then
    return jsonb_build_object('ok', false, 'error', 'Staff only');
  end if;

  select name into v_name from public.communities where id = p_id and deleted_at is null;
  if v_name is null then
    return jsonb_build_object('ok', false, 'error', 'Community not found');
  end if;

  -- Report the collision instead of letting the unique index raise: "duplicate key
  -- value violates constraint communities_district_uq" tells an admin nothing about
  -- which community already owns Ernakulam.
  if p_verified and v_district is not null then
    select id into v_clash
      from public.communities
     where id <> p_id
       and verified
       and deleted_at is null
       and lower(btrim(district)) = lower(v_district)
     limit 1;
    if v_clash is not null then
      return jsonb_build_object(
        'ok', false,
        'error', format('%s is already the official community for %s',
                        (select name from public.communities where id = v_clash), v_district),
        'conflict_id', v_clash
      );
    end if;
  end if;

  update public.communities
     set verified = p_verified,
         district = case when p_district is null then district else v_district end,
         updated_at = now(),
         updated_by = auth.uid()
   where id = p_id;

  insert into public.audit_logs (actor_id, action, subject_type, subject_id, meta)
  values (
    auth.uid(),
    case when p_verified then 'Community marked Official' else 'Community verification removed' end,
    'community',
    p_id::text,
    jsonb_build_object('name', v_name, 'district', v_district)
  );

  return jsonb_build_object('ok', true, 'verified', p_verified, 'district', v_district);
end;
$$;

revoke all on function public.p_community_set_official(uuid, boolean, text) from public, anon;
grant execute on function public.p_community_set_official(uuid, boolean, text) to authenticated, service_role;
