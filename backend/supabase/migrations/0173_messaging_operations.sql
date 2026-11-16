-- ============================================================================
--  0173 — Creating, joining and leaving a group or channel
--
--  Membership changes go through functions rather than straight table writes,
--  for one reason: every one of them has a rule that a client cannot be trusted
--  to apply. Who may add. Who may promote. Whether a channel has room. Whether
--  the last owner is about to leave and strand the thread.
--
--  SYSTEM MESSAGES, WRITTEN BY THE DATABASE
--
--  "Ravi added Priya" is not decoration; in a group with an admin who can add
--  people it is the audit trail, and it is the thing that makes an unexpected
--  membership explicable rather than alarming. Written by a trigger so it
--  cannot be skipped by whichever client performed the change.
--
--  LEAVING MEANS SOMETHING
--
--  Members are added to cohort groups in bulk, from an import. That is
--  defensible — someone enrolled in BOSS expects to be in the BOSS group — but
--  only while leaving still works. So a bulk source never clears a previous
--  departure: re-running the same spreadsheet next month cannot put back the
--  people who left, which is otherwise exactly what would happen, silently and
--  repeatedly. An admin can still re-add one person deliberately.
-- ============================================================================

alter type public.message_kind add value if not exists 'system';

/* A system note is written by the platform, not by a person. Attributing
   "Priya left" to Priya would render as something Priya said. The insert path
   for real messages is unaffected: the RLS policy still requires
   sender_id = auth.uid(), so a client cannot post anonymously — only this
   trigger, which runs as definer, can. */
alter table public.messages alter column sender_id drop not null;

-- ------------------------------------------------------------ create ------

create or replace function public.conversation_create(
  p_kind        text,
  p_title       text,
  p_description text default null,
  p_post_policy text default 'everyone',
  p_join_policy text default 'invite',
  p_community   uuid default null,
  p_programme   text default null,
  p_slug        text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_staff boolean := public.is_platform_staff();
  v_id    uuid;
  v_slug  text := nullif(lower(btrim(coalesce(p_slug, ''))), '');
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in first');
  end if;
  if p_kind not in ('group', 'channel') then
    return jsonb_build_object('ok', false, 'error', 'A conversation is created as a group or a channel');
  end if;
  if btrim(coalesce(p_title, '')) = '' then
    return jsonb_build_object('ok', false, 'error', 'Give it a name');
  end if;

  /* Anyone may start an ordinary group — that is just messaging. A broadcast
     channel, a cohort group, or anything bolted to a community is staff work,
     because all three carry the platform's voice rather than a member's. */
  if not v_staff then
    if p_kind = 'channel' then
      return jsonb_build_object('ok', false, 'error', 'Only the Uniklife team can create a channel');
    end if;
    if p_programme is not null or p_community is not null then
      return jsonb_build_object('ok', false, 'error', 'Only the Uniklife team can create a programme or community group');
    end if;
  end if;

  if p_programme is not null and p_programme not in ('boss', 'ubm', 'msgb', 'sip', 'vkm') then
    return jsonb_build_object('ok', false, 'error', 'Unknown programme');
  end if;

  if v_slug is not null and exists (select 1 from public.conversations where lower(slug) = v_slug) then
    return jsonb_build_object('ok', false, 'error', 'That short name is already taken');
  end if;

  insert into public.conversations (
    kind, title, description, post_policy, join_policy,
    community_id, programme, slug, created_by, last_message_at
  ) values (
    p_kind::public.conversation_kind,
    btrim(p_title),
    nullif(btrim(coalesce(p_description, '')), ''),
    case when p_kind = 'channel' then coalesce(nullif(p_post_policy, ''), 'admins') else coalesce(nullif(p_post_policy, ''), 'everyone') end,
    coalesce(nullif(p_join_policy, ''), 'invite'),
    p_community, p_programme, v_slug, v_uid, now()
  )
  returning id into v_id;

  /* The creator owns it. Without this the thread would exist with nobody able
     to manage it, which is only discovered when someone needs to. */
  insert into public.conversation_participants (conversation_id, user_id, role, join_source, added_by)
  values (v_id, v_uid, 'owner', 'direct', v_uid);

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- ------------------------------------------------------- add and remove ----

create or replace function public.conversation_add_members(
  p_conversation uuid,
  p_users        uuid[],
  p_source       text default 'admin'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conv  public.conversations;
  v_added int := 0;
  v_limit int;
  v_count int;
  u       uuid;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in first');
  end if;
  if not public.can_manage_conversation(p_conversation) then
    return jsonb_build_object('ok', false, 'error', 'Only an admin of this conversation can add people');
  end if;

  select * into v_conv from public.conversations where id = p_conversation;
  if not found then return jsonb_build_object('ok', false, 'error', 'No such conversation'); end if;

  v_limit := v_conv.member_limit;
  select count(*) into v_count from public.conversation_participants
  where conversation_id = p_conversation and left_at is null;

  foreach u in array coalesce(p_users, '{}') loop
    if v_limit is not null and v_count >= v_limit then
      exit;
    end if;

    /* Re-adding clears a departure rather than inserting a second row, so the
       unread count someone had stays theirs.

       But NOT for a bulk source. A spreadsheet re-run each month would
       otherwise put back everyone who had left, every time, and leaving would
       mean nothing. A person who left a programme group stays out until an
       admin deliberately re-adds them, or they rejoin themselves. */
    insert into public.conversation_participants (conversation_id, user_id, role, join_source, added_by)
    values (p_conversation, u, 'member', coalesce(p_source, 'admin'), auth.uid())
    on conflict (conversation_id, user_id) do update
      set left_at = null,
          join_source = excluded.join_source,
          added_by = excluded.added_by
      where public.conversation_participants.left_at is not null
        and coalesce(excluded.join_source, 'admin') not in ('import', 'programme');

    if found then
      v_added := v_added + 1;
      v_count := v_count + 1;
    end if;
  end loop;

  return jsonb_build_object('ok', true, 'added', v_added, 'full', v_limit is not null and v_count >= v_limit);
end;
$$;

create or replace function public.conversation_remove_member(p_conversation uuid, p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.can_manage_conversation(p_conversation) then
    return jsonb_build_object('ok', false, 'error', 'Only an admin can remove someone');
  end if;
  update public.conversation_participants
  set left_at = now()
  where conversation_id = p_conversation and user_id = p_user and left_at is null;
  return jsonb_build_object('ok', found);
end;
$$;

/* Leaving is always yours to do — except for the last owner, who would leave a
   group nobody can administer. They hand it over or archive it. */
create or replace function public.conversation_leave(p_conversation uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  v_role text;
  v_owners int;
begin
  select role into v_role from public.conversation_participants
  where conversation_id = p_conversation and user_id = v_uid and left_at is null;
  if v_role is null then
    return jsonb_build_object('ok', false, 'error', 'You are not in this conversation');
  end if;

  if v_role = 'owner' then
    select count(*) into v_owners from public.conversation_participants
    where conversation_id = p_conversation and role = 'owner' and left_at is null;
    if v_owners <= 1 then
      return jsonb_build_object('ok', false, 'error',
        'You are the only owner. Make someone else an owner first, or archive the group.');
    end if;
  end if;

  update public.conversation_participants
  set left_at = now()
  where conversation_id = p_conversation and user_id = v_uid;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.conversation_set_role(p_conversation uuid, p_user uuid, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.can_manage_conversation(p_conversation) then
    return jsonb_build_object('ok', false, 'error', 'Only an admin can change roles');
  end if;
  if p_role not in ('owner', 'admin', 'member') then
    return jsonb_build_object('ok', false, 'error', 'Unknown role');
  end if;
  update public.conversation_participants
  set role = p_role
  where conversation_id = p_conversation and user_id = p_user and left_at is null;
  return jsonb_build_object('ok', found);
end;
$$;

-- --------------------------------------------------------- system notes ----

/* Written by the database so no client can perform a membership change without
   leaving the trace that explains it. */
create or replace function public.tg_conversation_membership_note()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text;
  v_who   text;
  v_body  text;
begin
  select coalesce(name, handle, 'Someone') into v_who
  from public.profiles where id = coalesce(new.user_id, old.user_id);

  select coalesce(name, handle, 'An admin') into v_actor
  from public.profiles where id = coalesce(new.added_by, auth.uid());

  if tg_op = 'INSERT' then
    /* A one-to-one thread needs no announcement; it is two people who chose
       to talk. Nor does the creator announcing themselves. */
    if exists (select 1 from public.conversations c where c.id = new.conversation_id and c.kind = 'direct') then
      return new;
    end if;
    if new.role = 'owner' and new.added_by = new.user_id then
      return new;
    end if;
    v_body := case
      when new.join_source in ('import', 'programme') then format('%s was added by the Uniklife team', v_who)
      when new.added_by is not null and new.added_by <> new.user_id then format('%s added %s', v_actor, v_who)
      else format('%s joined', v_who)
    end;
  elsif tg_op = 'UPDATE' and old.left_at is null and new.left_at is not null then
    v_body := format('%s left', v_who);
  elsif tg_op = 'UPDATE' and old.left_at is not null and new.left_at is null then
    v_body := format('%s rejoined', v_who);
  else
    return new;
  end if;

  insert into public.messages (conversation_id, sender_id, kind, body)
  values (new.conversation_id, null, 'system', jsonb_build_object('text', v_body));

  return new;
end;
$$;

drop trigger if exists trg_conversation_membership_note on public.conversation_participants;
create trigger trg_conversation_membership_note
  after insert or update of left_at on public.conversation_participants
  for each row execute function public.tg_conversation_membership_note();

-- ---------------------------------------------------------------- grants ---

revoke all on function public.conversation_create(text, text, text, text, text, uuid, text, text) from public, anon;
revoke all on function public.conversation_add_members(uuid, uuid[], text) from public, anon;
revoke all on function public.conversation_remove_member(uuid, uuid) from public, anon;
revoke all on function public.conversation_leave(uuid) from public, anon;
revoke all on function public.conversation_set_role(uuid, uuid, text) from public, anon;

grant execute on function public.conversation_create(text, text, text, text, text, uuid, text, text) to authenticated;
grant execute on function public.conversation_add_members(uuid, uuid[], text) to authenticated;
grant execute on function public.conversation_remove_member(uuid, uuid) to authenticated;
grant execute on function public.conversation_leave(uuid) to authenticated;
grant execute on function public.conversation_set_role(uuid, uuid, text) to authenticated;
