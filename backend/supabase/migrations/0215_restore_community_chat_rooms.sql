-- Restore the 59 community group chats 0207 archived — they are read on the
-- community's own page, and archiving them broke that page too.
--
-- 0207 archived every conversation with `community_id is not null` to take
-- district group chats out of Channels. But 0206, the migration that made
-- Channels a level-only surface, said the reason a district room could leave
-- Channels was that "it is read on that community's own page" — the community
-- detail screen's Chat tab queries `conversations` by `community_id` and
-- filters `archived_at is null`, exactly like Channels does. Archiving these
-- rooms took them out of both places at once, not just Channels, so every
-- community's Chat tab and Overview "Chat" action showed "No rooms yet" /
-- "Join to see the conversation" — reported 2026-09-15.
--
-- Channels does not regress: `browse_rooms()` (0206) already excludes every
-- room with `community_id is not null` regardless of `archived_at`, so
-- restoring these rooms re-populates only the community pages they belong to.

begin;

update public.conversations c
   set archived_at = null
 where c.id in (select conversation_id from public.archived_district_rooms)
   and c.archived_at is not null;

commit;
