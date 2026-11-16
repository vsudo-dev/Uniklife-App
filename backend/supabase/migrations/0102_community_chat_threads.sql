-- Community chat and threads: the three things that made them non-functional.
--
-- Each was found by running the app's own queries as a real signed-in member, not by
-- reading policies — two of them look correct on paper and fail in practice.
--
--   1. Deleting your own message silently did nothing. There is no DELETE policy on
--      community_messages, so RLS filtered the row out and PostgREST returned success
--      for zero rows affected. The UI had no way to tell.
--
--   2. Every thread reported "0 replies" however many it had. reply_count is a stored
--      column that nothing ever wrote to.
--
--   3. Chat was permanently dead in any community without a `general` channel, because
--      creating one requires community-admin rights and the app asks every member to
--      create it on open. Communities made before channels existed have none, and a
--      member cannot fix it.

/* ------------------------- 1. deleting messages -------------------------- */

-- Author deletes their own; community admins and platform staff moderate. Without the
-- moderation arm, the only way to remove abuse from a group chat is a DB console.
drop policy if exists p_cmsg_delete on public.community_messages;
create policy p_cmsg_delete on public.community_messages
  for delete
  using (
    author_id = (select auth.uid())
    or exists (
      select 1 from public.community_channels ch
       where ch.id = community_messages.channel_id
         and public.is_community_admin(ch.community_id)
    )
    or (select public.is_platform_staff())
  );

-- Same for threads and replies: the author policy already covers self-delete, but a
-- moderator could not remove anything. Added as separate DELETE policies so the
-- existing author-only ALL policies keep governing insert and update.
drop policy if exists p_disc_delete_mod on public.discussions;
create policy p_disc_delete_mod on public.discussions
  for delete
  using (
    author_id = (select auth.uid())
    or public.is_community_admin(community_id)
    or (select public.is_platform_staff())
  );

drop policy if exists p_drep_delete_mod on public.discussion_replies;
create policy p_drep_delete_mod on public.discussion_replies
  for delete
  using (
    author_id = (select auth.uid())
    or exists (
      select 1 from public.discussions d
       where d.id = discussion_replies.discussion_id
         and public.is_community_admin(d.community_id)
    )
    or (select public.is_platform_staff())
  );

/* --------------------------- 2. reply counts ----------------------------- */

create or replace function public.sync_discussion_reply_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Recomputed rather than incremented. An increment drifts the moment anything
  -- deletes a reply outside this trigger, and the count is small enough that being
  -- exact costs nothing.
  update public.discussions d
     set reply_count = (
           select count(*) from public.discussion_replies r
            where r.discussion_id = d.id
         )
   where d.id = coalesce(new.discussion_id, old.discussion_id);
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_discussion_reply_count on public.discussion_replies;
create trigger trg_discussion_reply_count
  after insert or delete on public.discussion_replies
  for each row execute function public.sync_discussion_reply_count();

-- Fix the counts that are already wrong.
update public.discussions d
   set reply_count = (
         select count(*) from public.discussion_replies r where r.discussion_id = d.id
       )
 where d.reply_count is distinct from (
         select count(*) from public.discussion_replies r where r.discussion_id = d.id
       );

/* ------------------------ 3. the general channel ------------------------- */

-- Any MEMBER can get the community's default channel, creating it on first use.
-- Definer, because the table's write policy is admin-only and should stay that way —
-- this hands out exactly one channel named 'general' and nothing else, so it cannot be
-- used to spam channels or to create one in a community you are not in.
create or replace function public.p_community_ensure_channel(p_community uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id   uuid;
  v_name text;
begin
  if p_community is null then
    return jsonb_build_object('ok', false, 'error', 'Missing community');
  end if;
  if not public.is_community_member(p_community) then
    return jsonb_build_object('ok', false, 'error', 'Join this community to chat');
  end if;

  -- community_channels has no created_at; position is the only ordering it carries,
  -- with id as a stable tiebreak so the same channel is returned every time.
  select id, name into v_id, v_name
    from public.community_channels
   where community_id = p_community
   order by position nulls last, id
   limit 1;

  if v_id is null then
    insert into public.community_channels (community_id, name, kind, position)
    values (p_community, 'general', 'text', 0)
    returning id, name into v_id, v_name;
  end if;

  return jsonb_build_object('ok', true, 'id', v_id, 'name', coalesce(v_name, 'general'));
end;
$$;

revoke all on function public.p_community_ensure_channel(uuid) from public, anon;
grant execute on function public.p_community_ensure_channel(uuid) to authenticated, service_role;

-- Backfill: every live community gets its default channel, so no existing group is
-- left with dead chat waiting for someone with admin rights to open it.
insert into public.community_channels (community_id, name, kind, position)
select c.id, 'general', 'text', 0
  from public.communities c
 where c.deleted_at is null
   and not exists (
     select 1 from public.community_channels ch where ch.community_id = c.id
   );
