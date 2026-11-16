-- ============================================================================
--  0176 — Staff can see what they are allowed to manage, and an owner cannot
--         be demoted out of existence
--
--  THREE GAPS, ALL FOUND BY BUILDING ON TOP OF 0172
--
--  1. STAFF COULD MANAGE WHAT THEY COULD NOT SEE.
--
--     `can_manage_conversation` ends with `or is_platform_staff()`, so staff can
--     administer any thread. `can_access_conversation` does not, so they can
--     only READ threads they are in. The admin console is meant to list every
--     group and channel on the platform; instead it listed the handful its
--     operator happened to belong to — and, worse, it looked complete. The ten
--     programme conversations are owned by one staff row, so a second admin saw
--     none of them.
--
--     Staff reading private messages is a real power, so it is granted
--     deliberately and narrowly: they can read conversation and participant
--     ROWS, which is what an administration screen needs. Message BODIES stay
--     participant-only. An admin can see that a group exists, who is in it and
--     who added them, without being able to read what people said in it.
--
--  2. THE LAST OWNER COULD BE DEMOTED.
--
--     `conversation_leave` refuses to let the only owner walk out, because that
--     strands a group nobody can administer. `conversation_set_role` had no such
--     guard, so the same end state was one dropdown away. Closing one door and
--     leaving the other open is not a guard, it is a speed bump.
--
--  3. `conversation_create` COULD NOT SET A MEMBER LIMIT.
--
--     The column exists and the console offers the field, so it was being set
--     by a follow-up update that could fail on its own — leaving a created
--     group with no cap and a half-succeeded message. It is a parameter now.
-- ============================================================================

-- --------------------------------------------------------- staff can look --

drop policy if exists p_conv_read on public.conversations;
create policy p_conv_read on public.conversations
  for select to authenticated
  using (
    public.can_access_conversation(id)
    or (select public.is_platform_staff())
  );

drop policy if exists p_part_read on public.conversation_participants;
create policy p_part_read on public.conversation_participants
  for select to authenticated
  using (
    public.can_access_conversation(conversation_id)
    or (select public.is_platform_staff())
  );

/* Message bodies are deliberately NOT widened. Administering a group means
   knowing it exists and who is in it; it does not mean reading the
   conversation. If moderation ever needs message access it should be its own
   explicit, audited path rather than a quiet clause here. */

-- -------------------------------------------------- keep an owner in place --

create or replace function public.conversation_set_role(p_conversation uuid, p_user uuid, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current text;
  v_owners  int;
begin
  if not public.can_manage_conversation(p_conversation) then
    return jsonb_build_object('ok', false, 'error', 'Only an admin can change roles');
  end if;
  if p_role not in ('owner', 'admin', 'member') then
    return jsonb_build_object('ok', false, 'error', 'Unknown role');
  end if;

  select role into v_current from public.conversation_participants
  where conversation_id = p_conversation and user_id = p_user and left_at is null;
  if v_current is null then
    return jsonb_build_object('ok', false, 'error', 'They are not in this conversation');
  end if;

  /* The same rule `conversation_leave` enforces, by the other route. */
  if v_current = 'owner' and p_role <> 'owner' then
    select count(*) into v_owners from public.conversation_participants
    where conversation_id = p_conversation and role = 'owner' and left_at is null;
    if v_owners <= 1 then
      return jsonb_build_object('ok', false, 'error',
        'That is the only owner. Make someone else an owner first.');
    end if;
  end if;

  update public.conversation_participants
  set role = p_role
  where conversation_id = p_conversation and user_id = p_user and left_at is null;

  return jsonb_build_object('ok', true);
end;
$$;

-- ------------------------------------------------ a limit at creation time --

create or replace function public.conversation_create(
  p_kind         text,
  p_title        text,
  p_description  text default null,
  p_post_policy  text default 'everyone',
  p_join_policy  text default 'invite',
  p_community    uuid default null,
  p_programme    text default null,
  p_slug         text default null,
  p_member_limit integer default null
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
  if p_member_limit is not null and p_member_limit < 1 then
    return jsonb_build_object('ok', false, 'error', 'A member limit has to be at least 1');
  end if;
  if v_slug is not null and exists (select 1 from public.conversations where lower(slug) = v_slug) then
    return jsonb_build_object('ok', false, 'error', 'That short name is already taken');
  end if;

  insert into public.conversations (
    kind, title, description, post_policy, join_policy,
    community_id, programme, slug, member_limit, created_by, last_message_at
  ) values (
    p_kind::public.conversation_kind,
    btrim(p_title),
    nullif(btrim(coalesce(p_description, '')), ''),
    case when p_kind = 'channel' then coalesce(nullif(p_post_policy, ''), 'admins')
         else coalesce(nullif(p_post_policy, ''), 'everyone') end,
    coalesce(nullif(p_join_policy, ''), 'invite'),
    p_community, p_programme, v_slug, p_member_limit, v_uid, now()
  )
  returning id into v_id;

  insert into public.conversation_participants (conversation_id, user_id, role, join_source, added_by)
  values (v_id, v_uid, 'owner', 'direct', v_uid);

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

/* The eight-argument version would otherwise stay callable and silently ignore
   a member limit the caller thought it had set. */
drop function if exists public.conversation_create(text, text, text, text, text, uuid, text, text);

revoke all on function public.conversation_create(text, text, text, text, text, uuid, text, text, integer) from public, anon;
grant execute on function public.conversation_create(text, text, text, text, text, uuid, text, text, integer) to authenticated;
