-- Groups and channels become a place of their own, gated by member level.
--
-- WHAT ALREADY EXISTED, AND WHY THIS IS SMALL
--
-- A group and a channel are not new objects. Since 0175 they are both rows in
-- `conversations` with `kind` in ('group','channel'), and `post_policy` is the
-- single column that separates them: a group is a room anyone may speak in, a
-- channel is one where only admins may. They already carry membership, unread
-- counts, images, replies, reactions, realtime and read receipts, because those
-- are properties of the conversation spine rather than of any screen.
--
-- So this migration adds three things and no new messaging:
--
--  1. An audience, the same pair of columns courses and events carry since
--     0195, so a room can be for UBM and above rather than for everybody. It is
--     read by the same `audience_allows()` — one rule, not a second one that
--     drifts.
--
--  2. Discoverability. Every room today is `join_policy = 'closed'`: you are
--     put in one by the community-join trigger or not at all. A directory of
--     rooms nobody can find or join is a list of locked doors, so rooms may now
--     be 'open' (join yourself, if your level is allowed) as well.
--
--  3. Announcements. A channel post an admin wants read is currently
--     indistinguishable from every other line of chat. `announcement` marks it
--     and `pinned_at` holds it at the top.
--
-- Reading a room is still `can_access_conversation()` — membership, unchanged.
-- The audience gates who may FIND and JOIN a room, not who may read one they
-- are already in; demoting a member's level must not silently cut them out of
-- a conversation they are part of.

begin;

-- 1. Audience ---------------------------------------------------------------

alter table public.conversations
  add column if not exists audience_all boolean not null default true,
  add column if not exists audience_levels text[] not null default '{}'::text[];

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.conversations'::regclass
       and conname = 'conversations_audience_levels_valid'
  ) then
    alter table public.conversations
      add constraint conversations_audience_levels_valid
      check (audience_levels <@ array['boss','ubm','msgb','sip','vkm']::text[]);
  end if;

  -- "Everyone" and "a set of levels" are two states, not one. An empty array
  -- with audience_all false means nobody, which is a real (if unhelpful) thing
  -- to have configured; an empty array with audience_all true is the open case.
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.conversations'::regclass
       and conname = 'conversations_audience_shape'
  ) then
    alter table public.conversations
      add constraint conversations_audience_shape
      check (not audience_all or cardinality(audience_levels) = 0);
  end if;
end $$;

-- 2. Discoverability --------------------------------------------------------

-- The column already permits 'open'; every row simply says 'closed' today,
-- which is why nothing is discoverable. Nothing to widen — only an index, so
-- that listing the rooms does not read the whole conversation table.

create index if not exists conversations_room_directory_idx
  on public.conversations (kind, archived_at)
  where kind in ('group', 'channel');

-- 3. Announcements ----------------------------------------------------------

alter table public.messages
  add column if not exists announcement boolean not null default false,
  add column if not exists pinned_at timestamptz;

create index if not exists messages_pinned_idx
  on public.messages (conversation_id, pinned_at desc)
  where pinned_at is not null;

commit;

-- 4. The directory ----------------------------------------------------------
--
-- A browse list cannot come from a plain select: `p_conv_read` is membership,
-- and rightly so — loosening it to make a directory work would open every room
-- a member has not joined to reading its contents. This returns the shell of a
-- room (name, blurb, counts) and never a message, so what a directory needs is
-- all it can leak.

create or replace function public.browse_rooms(
  p_query text default null,
  p_kind  text default null,
  p_limit int  default 100
)
returns table (
  id            uuid,
  kind          text,
  title         text,
  description   text,
  avatar_url    text,
  community_id  uuid,
  community_name text,
  post_policy   text,
  join_policy   text,
  audience_all  boolean,
  audience_levels text[],
  member_count  bigint,
  last_message_at timestamptz,
  is_member     boolean,
  can_join      boolean
)
language sql
stable security definer
set search_path to 'public'
as $function$
  with me as (select auth.uid() as uid)
  select c.id,
         c.kind::text,
         c.title,
         c.description,
         c.avatar_url,
         c.community_id,
         cm.name,
         c.post_policy,
         c.join_policy,
         c.audience_all,
         c.audience_levels,
         (select count(*) from public.conversation_participants p
           where p.conversation_id = c.id and p.left_at is null),
         c.last_message_at,
         mine.user_id is not null,
         -- Joinable when the room invites it and the level is allowed. A room
         -- already joined reports false: the button there is "Open", not "Join".
         (mine.user_id is null
          and c.join_policy = 'open'
          and public.audience_allows(c.audience_all, c.audience_levels, (select uid from me)))
    from public.conversations c
    left join public.communities cm on cm.id = c.community_id
    left join public.conversation_participants mine
      on mine.conversation_id = c.id
     and mine.user_id = (select uid from me)
     and mine.left_at is null
   where c.kind in ('group', 'channel')
     and c.archived_at is null
     and (p_kind is null or c.kind::text = p_kind)
     and (p_query is null or p_query = ''
          or c.title ilike '%' || p_query || '%'
          or coalesce(c.description, '') ilike '%' || p_query || '%')
     -- Either you are in it, or it is open to your level. A closed room you are
     -- not in is not yours to see the existence of.
     and (mine.user_id is not null
          or (c.join_policy = 'open'
              and public.audience_allows(c.audience_all, c.audience_levels, (select uid from me))))
   order by (mine.user_id is not null) desc, c.last_message_at desc nulls last, c.title
   limit greatest(1, least(coalesce(p_limit, 100), 500));
$function$;

revoke all on function public.browse_rooms(text, text, int) from public, anon;
grant execute on function public.browse_rooms(text, text, int) to authenticated;

-- 5. Joining ----------------------------------------------------------------

create or replace function public.join_room(p_conversation uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_c   public.conversations%rowtype;
begin
  if v_uid is null then
    raise exception 'Sign in to join a room' using errcode = '42501';
  end if;

  select * into v_c from public.conversations where id = p_conversation;
  if not found or v_c.archived_at is not null then
    raise exception 'That room is not available' using errcode = 'P0002';
  end if;
  if v_c.kind not in ('group', 'channel') then
    raise exception 'That is not a room you can join' using errcode = '42501';
  end if;

  -- Already in it, including a previous membership that was left: rejoining is
  -- reactivating the row, not stacking a second one.
  if exists (select 1 from public.conversation_participants
              where conversation_id = p_conversation and user_id = v_uid and left_at is null) then
    return true;
  end if;

  if v_c.join_policy <> 'open' then
    raise exception 'That room is invite only' using errcode = '42501';
  end if;
  if not public.audience_allows(v_c.audience_all, v_c.audience_levels, v_uid) then
    raise exception 'That room is for a different member level' using errcode = '42501';
  end if;
  if v_c.member_limit is not null
     and (select count(*) from public.conversation_participants
           where conversation_id = p_conversation and left_at is null) >= v_c.member_limit then
    raise exception 'That room is full' using errcode = '42501';
  end if;

  insert into public.conversation_participants (conversation_id, user_id, role, join_source)
  values (p_conversation, v_uid, 'member', 'directory')
  on conflict (conversation_id, user_id)
  do update set left_at = null;

  return true;
end;
$function$;

revoke all on function public.join_room(uuid) from public, anon;
grant execute on function public.join_room(uuid) to authenticated;

-- Leaving is `conversation_leave(p_conversation)`, which already exists and
-- already does exactly this. A second spelling of it would be one more thing to
-- keep in step for no gain.
