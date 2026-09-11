-- Take the district group chats out of circulation.
--
-- One group chat was created per district community — 59 of them, Tirupati
-- through Wanaparthy. They were the bulk of every room list on the platform and
-- the reason Channels read as a second Communities page. Groups and channels
-- are a member-level surface now (BOSS through VKM, one cohort group and one
-- announcements channel each), so the district rooms go.
--
-- ARCHIVED, NOT DELETED, AND WHY
--
-- Between them these 59 rooms hold 137 messages that real members wrote. There
-- is no delete RPC anywhere in this schema and that has always been deliberate:
-- a conversation holds other people's words, and an admin tidying a list is not
-- a reason to destroy them. Archiving is what the messaging console already
-- offers and what this does:
--
--   · gone from Channels — `browse_rooms()` filters `archived_at is null`
--   · gone from the inbox — rooms are excluded there entirely
--   · gone from the community page rail — same filter
--   · gone from the active tabs of the admin console, where they appear under
--     "Archived" with a "Bring back" button
--   · nobody can post in one — `can_post_in_conversation()` requires
--     `archived_at is null`
--
-- and every message, membership and read receipt survives untouched. One
-- update statement reverses it.
--
-- The district COMMUNITIES themselves are not touched. They keep their page,
-- their members, their events and their posts; it is only the chat room that
-- closes.

begin;

-- What was archived, so reversing this needs no guesswork about which rooms
-- were already archived beforehand.
create table if not exists public.archived_district_rooms (
  conversation_id uuid primary key,
  community_id    uuid,
  title           text,
  archived_at     timestamptz not null default now()
);

insert into public.archived_district_rooms (conversation_id, community_id, title)
select c.id, c.community_id, c.title
  from public.conversations c
 where c.kind in ('group', 'channel')
   and c.community_id is not null
   and c.archived_at is null
on conflict (conversation_id) do nothing;

update public.conversations c
   set archived_at = now()
 where c.id in (select conversation_id from public.archived_district_rooms)
   and c.archived_at is null;

commit;

-- To reverse:
--   update public.conversations set archived_at = null
--    where id in (select conversation_id from public.archived_district_rooms);
