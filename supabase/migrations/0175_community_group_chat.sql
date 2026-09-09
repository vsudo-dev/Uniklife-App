-- ============================================================================
--  0175 — Every community gets a real group chat
--
--  WHAT WAS THERE, AND WHY IT NEVER WORKED
--
--  `community_channels` + `community_messages` has existed for a while: 60
--  channels, all named "general", and two messages in total, ever. It had no
--  unread state, no message kinds, no read receipts, no realtime and no
--  membership of its own — it borrowed the community's. So a member could
--  neither tell that something had been said nor find it again afterwards, and
--  a chat nobody can tell has new messages is a chat nobody uses. The row count
--  is the evidence.
--
--  Rather than rebuild all of that a second time, a community's chat becomes a
--  conversation like any other: it lands in the same inbox, with the same
--  unread badge, the same realtime, the same composer. `community_id` on the
--  conversation is the only thing that makes it a community's.
--
--  MEMBERSHIP FOLLOWS THE COMMUNITY
--
--  Joining a district community puts you in its chat, and leaving takes you
--  out. Two lists of the same people, maintained separately, drift — and the
--  drift shows up as someone reading a group they have left.
--
--  The two existing messages are carried across. They are somebody's words.
-- ============================================================================

-- ------------------------------------------------------ a group per community

do $$
declare
  c      record;
  v_conv uuid;
begin
  for c in
    select id, name, slug, owner_id from public.communities where deleted_at is null
  loop
    insert into public.conversations (
      kind, title, description, slug, community_id,
      post_policy, join_policy, created_by, last_message_at
    )
    values (
      'group',
      c.name,
      'Group chat for the ' || c.name || ' community.',
      'community-' || c.slug,
      c.id,
      'everyone',
      /* Closed: you join the community, and the chat comes with it. A second
         join step for the same thing is a step nobody understands. */
      'closed',
      c.owner_id,
      now()
    )
    on conflict (lower(slug)) where slug is not null do nothing;

    select id into v_conv from public.conversations where community_id = c.id and kind = 'group' limit 1;
    if v_conv is null then continue; end if;

    /* The community's own roles carry over: an owner there owns the chat. */
    insert into public.conversation_participants (conversation_id, user_id, role, join_source, added_by)
    select v_conv, m.user_id,
           case when m.role in ('owner', 'admin') then m.role else 'member' end,
           'community', null
    from public.community_members m
    where m.community_id = c.id
    on conflict (conversation_id, user_id) do nothing;
  end loop;
end $$;

-- ------------------------------------------------- carry the old messages ---

insert into public.messages (conversation_id, sender_id, kind, body, created_at)
select conv.id, cm.author_id, 'text', jsonb_build_object('text', cm.text), cm.created_at
from public.community_messages cm
join public.community_channels ch on ch.id = cm.channel_id
join public.conversations conv on conv.community_id = ch.community_id and conv.kind = 'group'
where not exists (
  /* Idempotent: re-running must not duplicate somebody's message. */
  select 1 from public.messages m
  where m.conversation_id = conv.id
    and m.created_at = cm.created_at
    and m.body ->> 'text' = cm.text
);

update public.conversations c
set last_message = sub.text,
    last_message_at = sub.created_at
from (
  select conversation_id, body ->> 'text' as text, created_at,
         row_number() over (partition by conversation_id order by created_at desc) as rn
  from public.messages
) sub
where sub.conversation_id = c.id and sub.rn = 1 and c.community_id is not null;

-- ------------------------------------------- keep the two lists in step -----

create or replace function public.tg_community_member_chat()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_conv uuid;
begin
  if tg_op = 'DELETE' then
    select id into v_conv from public.conversations
    where community_id = old.community_id and kind = 'group' limit 1;
    if v_conv is not null then
      /* A soft leave, like every other departure — the messages they sent stay
         attributable and the thread keeps its history. */
      update public.conversation_participants
      set left_at = now()
      where conversation_id = v_conv and user_id = old.user_id and left_at is null;
    end if;
    return old;
  end if;

  select id into v_conv from public.conversations
  where community_id = new.community_id and kind = 'group' limit 1;
  if v_conv is not null then
    insert into public.conversation_participants (conversation_id, user_id, role, join_source, added_by)
    values (v_conv, new.user_id,
            case when new.role in ('owner', 'admin') then new.role else 'member' end,
            'community', null)
    on conflict (conversation_id, user_id) do update
      set left_at = null
      where public.conversation_participants.left_at is not null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_community_member_chat on public.community_members;
create trigger trg_community_member_chat
  after insert or delete on public.community_members
  for each row execute function public.tg_community_member_chat();

/* A new community should not launch without the chat its members expect. */
create or replace function public.tg_community_chat_create()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.conversations (
    kind, title, description, slug, community_id,
    post_policy, join_policy, created_by, last_message_at
  )
  values ('group', new.name, 'Group chat for the ' || new.name || ' community.',
          'community-' || new.slug, new.id, 'everyone', 'closed', new.owner_id, now())
  on conflict (lower(slug)) where slug is not null do nothing;
  return new;
end;
$$;

drop trigger if exists trg_community_chat_create on public.communities;
create trigger trg_community_chat_create
  after insert on public.communities
  for each row execute function public.tg_community_chat_create();
