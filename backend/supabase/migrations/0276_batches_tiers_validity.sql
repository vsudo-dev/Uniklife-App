-- 0276 — member batches, membership tiers, and LMS access validity.
--
-- WHAT
--   • member_batches     a cohort ("Batch 12"): optional start date, optional access
--                        length in months, optional fixed end date.
--   • membership_tiers   admin-editable plans — seeded General / Gold (6 months) /
--                        Diamond (12 months); staff can rename, re-time, add more.
--   • member_memberships one row per member that has a batch / tier / expiry set:
--                        batch, tier, lms_valid_until, where that date came from.
--   • courses.audience_tiers / audience_batches — who a course is open to, on top of
--                        the existing Uniklife-level audience (empty = no restriction).
--   • LMS validity is ENFORCED in the database: lesson_access_state() (which the lesson
--                        read policy, p_les_read, goes through) refuses an expired
--                        member, so web, app and the secure-video function all agree.
--
-- WHY A SEPARATE TABLE (not columns on profiles)
--   profiles is readable by everyone (p_profiles_read using true). Putting tier, batch
--   and expiry there would publish who is Diamond and when each member's access ends.
--   member_memberships is readable only by the member themself and by staff, and has
--   no client write path at all.
--
-- SAFETY (nothing changes for anyone today)
--   A member with no member_memberships row is "General, no batch, no expiry" — exactly
--   how every existing member behaves, so this migration changes no existing access.
--   Expiry is a stored DATE the admin sets, never silently derived later: editing a
--   batch's length does not move anyone's end date unless staff recalculate on purpose.
--   A computed end date that is already in the past is never applied automatically.

begin;

-- 1. tiers ------------------------------------------------------------------
create table if not exists public.membership_tiers (
  key             text primary key check (key ~ '^[a-z0-9][a-z0-9_-]{1,31}$'),
  name            text not null check (length(btrim(name)) between 1 and 60),
  rank            integer not null default 0,
  validity_months integer check (validity_months is null or validity_months between 1 and 120),
  color           text,
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

insert into public.membership_tiers (key, name, rank, validity_months, color) values
  ('general', 'General', 10, null, '#64748b'),
  ('gold',    'Gold',    20, 6,    '#d4a017'),
  ('diamond', 'Diamond', 30, 12,   '#0ea5e9')
on conflict (key) do nothing;

-- 2. batches ----------------------------------------------------------------
create table if not exists public.member_batches (
  id              uuid primary key default gen_random_uuid(),
  code            text not null check (length(btrim(code)) between 1 and 40),
  name            text,
  starts_on       date,
  validity_months integer check (validity_months is null or validity_months between 1 and 120),
  ends_on         date,
  active          boolean not null default true,
  notes           text,
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
-- "Batch 12", "batch 12" and " BATCH  12 " are the same batch.
create unique index if not exists uq_member_batches_code
  on public.member_batches (lower(regexp_replace(btrim(code), '\s+', ' ', 'g')));

-- 3. one row per member with membership facts -------------------------------
create table if not exists public.member_memberships (
  user_id         uuid primary key references public.profiles(id) on delete cascade,
  batch_id        uuid references public.member_batches(id) on delete set null,
  membership_tier text not null default 'general'
                  references public.membership_tiers(key) on update cascade on delete restrict,
  lms_valid_until timestamptz,
  validity_source text check (validity_source is null or validity_source in ('batch', 'tier', 'batch+tier', 'manual', 'import')),
  validity_note   text,
  updated_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists idx_member_memberships_batch on public.member_memberships (batch_id);
create index if not exists idx_member_memberships_tier  on public.member_memberships (membership_tier);
create index if not exists idx_member_memberships_valid on public.member_memberships (lms_valid_until);

-- 4. who may read / write ---------------------------------------------------
alter table public.membership_tiers  enable row level security;
alter table public.member_batches    enable row level security;
alter table public.member_memberships enable row level security;

-- Supabase's default privileges give anon/authenticated ALL on every new table.
revoke all on public.membership_tiers, public.member_batches, public.member_memberships from anon, authenticated;
grant select on public.membership_tiers, public.member_batches, public.member_memberships to authenticated;

drop policy if exists p_tiers_read on public.membership_tiers;
create policy p_tiers_read on public.membership_tiers for select to authenticated using (true);

drop policy if exists p_batches_read on public.member_batches;
create policy p_batches_read on public.member_batches for select to authenticated using (
  (select public.has_platform_permission('users.read'))
  or (select public.has_platform_permission('learning.write'))
  or (select public.has_platform_permission('learning.view'))
);

drop policy if exists p_memberships_read on public.member_memberships;
create policy p_memberships_read on public.member_memberships for select to authenticated using (
  user_id = (select auth.uid())
  or (select public.has_platform_permission('users.read'))
);
-- No insert/update/delete policy and no grant: every write goes through admin-ops.

-- 5. course audience: tiers and batches -------------------------------------
alter table public.courses
  add column if not exists audience_tiers   text[] not null default '{}',
  add column if not exists audience_batches uuid[] not null default '{}';

comment on column public.courses.audience_tiers is
  'Membership tiers a course is open to. Empty = every tier. Combined with audience_levels and audience_batches by AND.';
comment on column public.courses.audience_batches is
  'Batches a course is open to. Empty = every batch (including members with no batch).';

-- 6. validity maths ---------------------------------------------------------
-- The last day access is valid, as the end of that day in India.
create or replace function public.end_of_day_ist(p_day date)
returns timestamptz language sql immutable as $$
  select case when p_day is null then null
              else ((p_day::timestamp + interval '23 hours 59 minutes 59 seconds') at time zone 'Asia/Kolkata') end;
$$;

/* The end date for a batch + tier, or null = no limit.
     batch end = the batch's fixed end date, else (batch start, or p_from) + its months
     tier end  = p_from + the tier's months
   When both exist the LATER wins, so a Diamond in a short batch is never cut below
   what Diamond promises, and a 12-month batch is not shortened by a 6-month tier. */
create or replace function public.compute_lms_valid_until(p_batch uuid, p_tier text, p_from date default current_date)
returns timestamptz
language plpgsql stable security definer set search_path = public as $$
declare
  b public.member_batches%rowtype;
  t_months integer;
  b_end date;
  t_end date;
begin
  if p_batch is not null then
    select * into b from public.member_batches where id = p_batch;
    if found then
      b_end := case
        when b.ends_on is not null then b.ends_on
        when b.validity_months is not null then (coalesce(b.starts_on, p_from) + make_interval(months => b.validity_months))::date
      end;
    end if;
  end if;
  if p_tier is not null then
    select validity_months into t_months from public.membership_tiers where key = p_tier;
    if t_months is not null then t_end := (p_from + make_interval(months => t_months))::date; end if;
  end if;
  return public.end_of_day_ist(greatest(b_end, t_end));   -- greatest() ignores nulls
end;
$$;

create or replace function public.lms_access_expired(p_user uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select m.lms_valid_until < now() from public.member_memberships m where m.user_id = p_user), false);
$$;

-- 7. enforcement: lessons (and so every client) --------------------------------
-- Identical to the previous body except the "access expired" check after enrolment.
create or replace function public.lesson_access_state(p_lesson uuid, p_user uuid)
returns table(unlocked boolean, reason text, blocked_by uuid)
language plpgsql stable security definer set search_path = public as $$
declare
  v_course      uuid;
  v_author      uuid;
  v_sequential  boolean;
  v_chapter_seq boolean;
  v_is_preview  boolean;
  v_enrolled    boolean;
  v_release     timestamptz;
  v_prev        uuid;
  v_prev_done   timestamptz;
  v_mod_pos     integer;
  v_mod_id      uuid;
  v_prev_mod    uuid;
  v_block       uuid;
begin
  select c.id, c.author_id, coalesce(c.sequential_unlock, false),
         coalesce(c.chapter_sequential, false), coalesce(l.is_preview, false),
         m.position, m.id
    into v_course, v_author, v_sequential, v_chapter_seq, v_is_preview, v_mod_pos, v_mod_id
    from public.lessons l
    join public.course_modules m on m.id = l.module_id
    join public.courses c        on c.id = m.course_id
   where l.id = p_lesson;

  if v_course is null then
    return query select false, 'no such lesson', null::uuid;
    return;
  end if;

  if v_is_preview then
    return query select true, 'preview', null::uuid;
    return;
  end if;

  if p_user is null then
    return query select false, 'not signed in', null::uuid;
    return;
  end if;

  if p_user = v_author
     or (p_user = (select auth.uid()) and public.has_platform_permission('learning.view')) then
    return query select true, 'open', null::uuid;
    return;
  end if;

  select true into v_enrolled
    from public.enrollments e
   where e.course_id = v_course and e.user_id = p_user;

  if not coalesce(v_enrolled, false) then
    return query select false, 'not enrolled', null::uuid;
    return;
  end if;

  -- LMS validity (migration 0276). Free previews, the author and staff returned above.
  if public.lms_access_expired(p_user) then
    return query select false, 'access expired', null::uuid;
    return;
  end if;

  v_release := public.lesson_release_at(p_lesson, p_user);
  if v_release is not null and v_release > now() then
    return query select false, 'scheduled', null::uuid;
    return;
  end if;

  if v_sequential then
    select l.id into v_prev
      from public.lessons l
      join public.course_modules m on m.id = l.module_id
     where m.course_id = v_course
       and not coalesce(l.is_preview, false)
       and (m.position, l.position) <
           (select m2.position, l2.position
              from public.lessons l2
              join public.course_modules m2 on m2.id = l2.module_id
             where l2.id = p_lesson)
     order by m.position desc, l.position desc
     limit 1;

    if v_prev is not null then
      select lp.completed_at into v_prev_done
        from public.lesson_progress lp
       where lp.lesson_id = v_prev and lp.user_id = p_user;

      if v_prev_done is null then
        return query select false, 'finish the previous lesson', v_prev;
        return;
      end if;
    end if;
  end if;

  if v_chapter_seq then
    select m.id into v_prev_mod
      from public.course_modules m
     where m.course_id = v_course
       and exists (select 1 from public.lessons x where x.module_id = m.id)
       and (m.position, m.id) < (v_mod_pos, v_mod_id)
     order by m.position desc, m.id desc
     limit 1;

    if v_prev_mod is not null then
      select l.id into v_block
        from public.lessons l
        left join public.lesson_progress lp
          on lp.lesson_id = l.id and lp.user_id = p_user
       where l.module_id = v_prev_mod
         and not coalesce(l.is_preview, false)
         and lp.completed_at is null
       order by l.position, l.id
       limit 1;

      if v_block is not null then
        return query select false, 'finish the previous chapter', v_block;
        return;
      end if;
    end if;
  end if;

  return query select true, 'open', null::uuid;
end;
$$;

-- 8. enforcement: who may ENROL in a course ------------------------------------
-- null = allowed, otherwise which part of the audience said no.
create or replace function public.course_audience_block(p_course uuid, p_user uuid)
returns text
language plpgsql stable security definer set search_path = public as $$
declare
  c public.courses%rowtype;
  v_tier text;
  v_batch uuid;
begin
  select * into c from public.courses where id = p_course;
  if not found then return 'missing'; end if;

  -- The existing Uniklife-level rule, unchanged.
  if not public.audience_allows(c.audience_all, c.audience_levels, p_user) then return 'level'; end if;

  if coalesce(array_length(c.audience_tiers, 1), 0) > 0 then
    if p_user is null then return 'tier'; end if;
    select coalesce(m.membership_tier, 'general') into v_tier from public.member_memberships m where m.user_id = p_user;
    if not coalesce(v_tier, 'general') = any (c.audience_tiers) then return 'tier'; end if;
  end if;

  if coalesce(array_length(c.audience_batches, 1), 0) > 0 then
    if p_user is null then return 'batch'; end if;
    select m.batch_id into v_batch from public.member_memberships m where m.user_id = p_user;
    if v_batch is null or not v_batch = any (c.audience_batches) then return 'batch'; end if;
  end if;

  return null;
end;
$$;

create or replace function public.tg_enrollment_level_gate()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_block  text;
  v_levels text[];
begin
  if (select auth.role()) = 'service_role' then return new; end if;
  if public.is_platform_staff() then return new; end if;

  -- An expired member cannot take on a NEW course (their existing ones are
  -- protected at the lesson level by lesson_access_state).
  if public.lms_access_expired(new.user_id) then
    raise exception 'Your LMS access has ended. Contact the team to renew it.'
      using errcode = '42501', hint = 'access_expired',
            detail = '{"feature":"lms.course","reason":"access_expired"}';
  end if;

  v_block := public.course_audience_block(new.course_id, new.user_id);
  if v_block is null then return new; end if;

  if v_block = 'tier' then
    raise exception 'This course is not open to your membership'
      using errcode = '42501', hint = 'tier_required',
            detail = '{"feature":"lms.course","reason":"not_in_tier"}';
  elsif v_block = 'batch' then
    raise exception 'This course is not open to your batch'
      using errcode = '42501', hint = 'batch_required',
            detail = '{"feature":"lms.course","reason":"not_in_batch"}';
  end if;

  -- level (the original message and detail, so existing clients keep working)
  select audience_levels into v_levels from public.courses where id = new.course_id;
  raise exception 'This course is not open to % members', upper(coalesce(public.member_level(new.user_id), 'boss'))
    using errcode = '42501', hint = 'level_required',
          detail = format('{"feature":"lms.course","reason":"not_in_level","levels":"%s"}',
                          array_to_string(coalesce(v_levels, '{}'::text[]), ','));
end;
$$;

-- 9. what the signed-in member sees about their own membership ----------------
create or replace function public.my_membership()
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'tier',        jsonb_build_object('key', t.key, 'name', t.name, 'color', t.color),
    'batch',       case when b.id is null then null else jsonb_build_object('id', b.id, 'code', b.code, 'name', b.name) end,
    'valid_until', m.lms_valid_until,
    'expired',     coalesce(m.lms_valid_until < now(), false)
  )
  from (select 1) one
  left join public.member_memberships m on m.user_id = (select auth.uid())
  left join public.membership_tiers t on t.key = coalesce(m.membership_tier, 'general')
  left join public.member_batches b on b.id = m.batch_id;
$$;

-- 10. staff writes (service role only — called from the admin-ops edge function) ----
/* Apply membership facts to many members at once. Only the keys PRESENT in a row are
   touched, so a bulk "set batch" cannot change anyone's tier or date by accident.

   row keys:  id (uuid, required)
              batch_id        uuid | null (null = remove from batch)
              tier            tier key
              valid_until     timestamptz (explicit date: always applied)
              clear_validity  true = remove the limit (unlimited)
              recompute       true = work the end date out from the batch + tier now
              from            date the tier's months count from (default today)
   opts:      recompute_on_change  bool — also recompute when batch or tier actually changed

   A recomputed end date that is already in the past is NOT applied (a batch that
   started 8 months ago with 6 months validity would otherwise lock people out the
   moment they are added); such rows are counted in `validity_skipped_past`. An explicit
   valid_until is the staff member's decision and is always applied. */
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

/* Set the Uniklife level for many members. A plain set-based UPDATE (see 0230 for
   why not an upsert); only rows whose level actually changes are touched, and the
   trg_member_level_changed trigger records each change with origin 'admin'. */
create or replace function public.admin_bulk_set_level(p_ids uuid[], p_level text)
returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if lower(btrim(coalesce(p_level, ''))) not in ('boss', 'ubm', 'msgb', 'sip', 'vkm') then
    raise exception 'unknown level %', p_level;
  end if;
  with applied as (
    update public.profiles
       set uniklife_journey = lower(btrim(p_level)), uniklife_enrolled = true,
           updated_by_origin = 'admin', updated_at = now()
     where id = any (p_ids) and uniklife_journey is distinct from lower(btrim(p_level))
    returning 1)
  select count(*) into n from applied;
  return coalesce(n, 0);
end;
$$;

-- Service-role only. (revoke from public does NOT remove the default anon/authenticated
-- grants Supabase adds to new functions — they have to be named.)
revoke all on function public.admin_set_memberships(jsonb, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_bulk_set_level(uuid[], text)         from public, anon, authenticated;
revoke all on function public.compute_lms_valid_until(uuid, text, date)  from public, anon, authenticated;
revoke all on function public.lms_access_expired(uuid)                   from public, anon, authenticated;
revoke all on function public.course_audience_block(uuid, uuid)          from public, anon, authenticated;
revoke all on function public.end_of_day_ist(date)                       from public, anon, authenticated;
revoke all on function public.my_membership()                            from public, anon;
grant execute on function public.my_membership() to authenticated;

commit;
