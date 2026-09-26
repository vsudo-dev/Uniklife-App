-- ============================================================================
--  0174 — A group for each programme, and the wiring that fills it
--
--  Uniklife runs five programmes in order: BOSS → UBM → MSGB → SIP → VKM. Each
--  gets a cohort group and an announcements channel, because those are two
--  different jobs: members talk to each other in the group, and the team talks
--  to everyone in the channel without fifty replies underneath.
--
--  WHY MEMBERSHIP FOLLOWS THE PROFILE
--
--  A member's stage already lives on `profiles.uniklife_journey`, set by the
--  importer and by admins. Rather than ask an admin to maintain that AND a
--  group membership list, the group follows the stage: reach SIP and you are in
--  the SIP group. One fact, one place.
--
--  This is deliberate auto-add, and it is defensible for exactly one reason:
--  the person enrolled in the programme, and the group is part of what they
--  enrolled in. It stays defensible only while leaving works — so this never
--  overrides a departure, and a member who leaves the BOSS group is not put
--  back the next time their row is imported. That guard is in
--  `conversation_add_members` (0173) and this path inherits it.
--
--  ADVANCING A STAGE DOES NOT EVICT ANYONE
--
--  Moving from BOSS to UBM adds the UBM group and leaves BOSS alone. The
--  cohort you came through is a group of people you know; being silently
--  removed from it on promotion would be a strange reward.
-- ============================================================================

-- ------------------------------------------------------------- the groups --

do $$
declare
  r        record;
  v_owner  uuid;
  v_group  uuid;
  v_chan   uuid;
begin
  /* Someone has to own these. Staff can manage any conversation through
     `can_manage_conversation`, but posting requires participation, so the team
     is put in the room rather than given a key to it. */
  select user_id into v_owner from public.platform_staff order by created_at limit 1;

  for r in
    select * from (values
      ('boss', 'BOSS',  'Business Operations & Scale System'),
      ('ubm',  'UBM',   'Uniklife Business Mastery'),
      ('msgb', 'MSGB',  'Mastering Sales, Growth & Branding'),
      ('sip',  'SIP',   'Scale & Investment Programme'),
      ('vkm',  'VKM',   'VK Mentorship')
    ) as t(key, label, blurb)
  loop
    insert into public.conversations (kind, title, description, slug, programme, post_policy, join_policy, created_by, last_message_at)
    values ('group', r.label || ' cohort', r.blurb || ' — talk to the rest of your cohort.',
            r.key || '-cohort', r.key, 'everyone', 'closed', v_owner, now())
    on conflict (lower(slug)) where slug is not null do nothing
    returning id into v_group;

    insert into public.conversations (kind, title, description, slug, programme, post_policy, join_policy, created_by, last_message_at)
    values ('channel', r.label || ' announcements', 'Updates from the Uniklife team for ' || r.label || '.',
            r.key || '-announcements', r.key, 'admins', 'closed', v_owner, now())
    on conflict (lower(slug)) where slug is not null do nothing
    returning id into v_chan;

    if v_owner is not null then
      insert into public.conversation_participants (conversation_id, user_id, role, join_source, added_by)
      select c.id, v_owner, 'owner', 'direct', v_owner
      from public.conversations c
      where c.slug in (r.key || '-cohort', r.key || '-announcements')
      on conflict (conversation_id, user_id) do nothing;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------- follow the profile ---

/**
 * Put a member into the groups their stage entitles them to.
 *
 * Additive by design: it never removes anyone. Called by the trigger below and
 * directly by the importer, so a bulk import and a single admin edit take the
 * same path and cannot drift.
 */
create or replace function public.sync_programme_membership(p_user uuid, p_source text default 'programme')
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stage text;
  v_on    boolean;
  v_added int := 0;
  c       record;
begin
  select uniklife_journey, uniklife_enrolled into v_stage, v_on
  from public.profiles where id = p_user;

  if not coalesce(v_on, false) or v_stage is null then
    return 0;
  end if;

  for c in
    select id from public.conversations
    where programme = v_stage and archived_at is null
  loop
    /* The same guard as every other bulk add: someone who left stays out. */
    insert into public.conversation_participants (conversation_id, user_id, role, join_source, added_by)
    values (c.id, p_user, 'member', p_source, null)
    on conflict (conversation_id, user_id) do nothing;
    if found then v_added := v_added + 1; end if;
  end loop;

  return v_added;
end;
$$;

create or replace function public.tg_profile_programme_groups()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(new.uniklife_enrolled, false)
     and new.uniklife_journey is not null
     and (tg_op = 'INSERT'
          or new.uniklife_journey is distinct from old.uniklife_journey
          or coalesce(new.uniklife_enrolled, false) is distinct from coalesce(old.uniklife_enrolled, false))
  then
    perform public.sync_programme_membership(new.id, 'programme');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profile_programme_groups on public.profiles;
create trigger trg_profile_programme_groups
  after insert or update of uniklife_journey, uniklife_enrolled on public.profiles
  for each row execute function public.tg_profile_programme_groups();

-- ------------------------------------------------- add by name, for import --

/**
 * Resolve a spreadsheet cell to a conversation and put the member in it.
 *
 * The importer has a group NAME, not an id — a person filling in a sheet writes
 * "BOSS cohort", not a uuid. Matching accepts the slug or the title, case- and
 * space-insensitively, because both will be typed.
 *
 * Returns the names it could NOT resolve, rather than failing the row. An
 * unknown group is a typo in one cell; refusing to import the member over it
 * would be a poor trade, and the caller can show what was missed.
 */
create or replace function public.add_member_to_conversations_by_name(
  p_user  uuid,
  p_names text[],
  p_source text default 'import'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  n        text;
  v_id     uuid;
  v_added  int := 0;
  v_missed text[] := '{}';
begin
  if p_user is null then
    return jsonb_build_object('ok', false, 'error', 'No user');
  end if;

  foreach n in array coalesce(p_names, '{}') loop
    if btrim(coalesce(n, '')) = '' then continue; end if;

    select id into v_id from public.conversations
    where archived_at is null
      and (
        lower(slug) = lower(btrim(n))
        or lower(regexp_replace(coalesce(title, ''), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(n), '\s+', ' ', 'g'))
      )
    order by (lower(slug) = lower(btrim(n))) desc
    limit 1;

    if v_id is null then
      v_missed := v_missed || n;
      continue;
    end if;

    insert into public.conversation_participants (conversation_id, user_id, role, join_source, added_by)
    values (v_id, p_user, 'member', coalesce(p_source, 'import'), null)
    on conflict (conversation_id, user_id) do nothing;
    if found then v_added := v_added + 1; end if;
  end loop;

  return jsonb_build_object('ok', true, 'added', v_added, 'unmatched', to_jsonb(v_missed));
end;
$$;

revoke all on function public.sync_programme_membership(uuid, text) from public, anon, authenticated;
revoke all on function public.add_member_to_conversations_by_name(uuid, text[], text) from public, anon, authenticated;
grant execute on function public.sync_programme_membership(uuid, text) to service_role;
grant execute on function public.add_member_to_conversations_by_name(uuid, text[], text) to service_role;

comment on function public.add_member_to_conversations_by_name is
  'Importer helper. Matches a group or channel by slug or title and adds the member. Returns names it could not match instead of failing the row.';
-- ------------------------------------------------------------- backfill ----

/* Everyone already enrolled, put where they belong. The trigger only fires on
   change, so without this the existing cohort members would be missing from
   their own groups until something happened to touch their profile. */
do $$
declare r record; n int; total int := 0;
begin
  for r in select id from public.profiles where uniklife_enrolled is true and uniklife_journey is not null loop
    n := public.sync_programme_membership(r.id, 'programme');
    total := total + coalesce(n, 0);
  end loop;
  raise notice 'programme groups backfilled: % memberships', total;
end $$;

