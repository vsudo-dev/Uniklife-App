-- ============================================================================
--  0201_wipe_businesses.sql
--
--  Every business row is removed, at the owner's instruction.
--
--  Sixteen businesses were live and none of them were wanted: fourteen carried
--  no owner_id at all — created during setup, with no members, no posts and no
--  catalogue behind them — and the remaining two were the seeded pair,
--  "Unikbiz HQ" and "User Created Co". Together they were the whole of the
--  directory, so the app was showing a list of businesses that belonged to
--  nobody.
--
--  This is DATA, not schema. It is written as a migration for the same reason
--  0008_wipe_content.sql was: a destructive act performed against the live
--  database should be in the tree where the next person can find it, rather
--  than living only in somebody's shell history. Replaying it on a fresh
--  database deletes nothing, because there is nothing to delete.
--
--  WHAT GOES WITH THEM
--
--  Every foreign key into businesses is already ON DELETE CASCADE or SET NULL,
--  so a plain DELETE is sufficient and leaves nothing dangling. Counted before
--  running, so the blast radius was a decision and not a surprise:
--
--    business_members       2  cascade
--    catalogue_items        1  cascade
--    locker_files           4  cascade
--    profiles.active_business_id
--                           1  set null
--    posts, events, followers, team, catalogue_categories
--                           0
--
--  A backup of all of it was taken immediately beforehand.
--
--  NOTE ON STORAGE: the four locker_files rows go, but the objects they point
--  at in R2 do not — nothing in the database can reach them afterwards. They
--  are four orphaned blobs, not a leak, and are left for a storage sweep.
-- ============================================================================

-- CORRECTION, same day. This deleted sixteen rows and one of them was the
-- owner's own page. It was listed as "Unikbiz HQ" when the delete was agreed
-- and renamed to "Uniklife Groups" minutes later, so the name it was approved
-- under was already stale — verified, GST-flagged, published, carrying the
-- owner's phone number. It was restored from the backup, column for column,
-- along with its business_members row. Fifteen deletions stand; this one does
-- not. Kept visible here rather than rewritten, because a migration that
-- quietly disagrees with what the database contains is worse than one that
-- explains itself.
delete from public.businesses
 where name <> 'Uniklife Groups';

-- Clear any profile still pointing at one of the deleted pages.
--
-- Scoped to rows whose target is actually gone, rather than blanking the
-- column outright. The unscoped version was safe only while the table was
-- empty; now that one business survives, it would quietly unlink its owner
-- from their own page on any replay. ON DELETE SET NULL has already done this
-- for the real deletions — this states the end result for the reader and is a
-- no-op when it is already true.
update public.profiles p
   set active_business_id = null
 where p.active_business_id is not null
   and not exists (select 1 from public.businesses b where b.id = p.active_business_id);
