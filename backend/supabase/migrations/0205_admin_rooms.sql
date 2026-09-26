-- Staff can run groups and channels without joining every one of them.
--
-- `browse_rooms()` answers a member's question — what can I see and join. An
-- admin's question is different: show me every room on the platform, including
-- the closed ones and the ones I am not in, so I can create one, point it at a
-- member level, and post an announcement into it.
--
-- Two things are needed for that, and deliberately no more.
--
--  1. A staff listing. Same shape as `browse_rooms` so the admin screen and the
--     member screen render the same object, with the membership filter removed
--     and `is_platform_staff()` in its place.
--
--  2. Staff management rights on a ROOM. `can_manage_conversation()` is owner
--     or admin of that conversation, which is right and stays right for direct
--     messages — nobody should be able to edit a DM they are not in, staff
--     included. This widens it only for kind in ('group','channel'): the rooms
--     that are platform furniture rather than private correspondence.
--
-- Posting an announcement needs no new grant. An admin posts by being in the
-- room as an admin, which `can_post_in_conversation()` already allows and which
-- leaves their name on the message — an announcement from nobody, inserted
-- invisibly, is worse than one with an author.

begin;

create or replace function public.can_manage_conversation(cid uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select exists (
    select 1
    from public.conversation_participants p
    where p.conversation_id = cid
      and p.user_id = (select auth.uid())
      and p.left_at is null
      and p.role in ('owner', 'admin')
  )
  -- Staff may manage rooms, which are platform furniture. Not direct messages:
  -- a DM is private correspondence and there is no admin reason to edit one.
  or exists (
    select 1 from public.conversations c
    where c.id = cid
      and c.kind in ('group', 'channel')
      and (select public.is_platform_staff())
  );
$function$;

commit;

create or replace function public.admin_list_rooms(
  p_query text default null,
  p_limit int default 300
)
returns table (
  id              uuid,
  kind            text,
  title           text,
  description     text,
  avatar_url      text,
  community_id    uuid,
  community_name  text,
  post_policy     text,
  join_policy     text,
  audience_all    boolean,
  audience_levels text[],
  member_count    bigint,
  last_message_at timestamptz,
  archived        boolean,
  is_member       boolean
)
language sql
stable security definer
set search_path to 'public'
as $function$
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
         c.archived_at is not null,
         mine.user_id is not null
    from public.conversations c
    left join public.communities cm on cm.id = c.community_id
    left join public.conversation_participants mine
      on mine.conversation_id = c.id
     and mine.user_id = (select auth.uid())
     and mine.left_at is null
   where (select public.is_platform_staff())
     and c.kind in ('group', 'channel')
     and (p_query is null or p_query = ''
          or c.title ilike '%' || p_query || '%'
          or coalesce(cm.name, '') ilike '%' || p_query || '%')
   order by c.last_message_at desc nulls last, c.title
   limit greatest(1, least(coalesce(p_limit, 300), 1000));
$function$;

revoke all on function public.admin_list_rooms(text, int) from public, anon;
grant execute on function public.admin_list_rooms(text, int) to authenticated;

-- Put a staff member into a room as an admin, so they can post into it.
-- Separate from `join_room` on purpose: that one is the member path and obeys
-- the audience, this one is the staff path and is recorded as such.
create or replace function public.admin_join_room(p_conversation uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_uid uuid := auth.uid();
begin
  if not public.is_platform_staff() then
    raise exception 'Staff only' using errcode = '42501';
  end if;
  if not exists (select 1 from public.conversations
                  where id = p_conversation and kind in ('group','channel')) then
    raise exception 'That is not a room' using errcode = 'P0002';
  end if;

  insert into public.conversation_participants (conversation_id, user_id, role, join_source)
  values (p_conversation, v_uid, 'admin', 'staff')
  on conflict (conversation_id, user_id)
  do update set left_at = null, role = 'admin';

  return true;
end;
$function$;

revoke all on function public.admin_join_room(uuid) from public, anon;
grant execute on function public.admin_join_room(uuid) to authenticated;
