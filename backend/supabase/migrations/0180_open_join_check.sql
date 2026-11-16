-- ============================================================================
--  0180 — Ask whether a group is open to join, without needing to see it first
--
--  0179 removed the recursion but the open-group case still failed, and the
--  reason is the same shape of mistake one level along.
--
--  The insert policy tested `exists (select 1 from conversations c where ...)`.
--  That subquery is subject to `p_conv_read` on `conversations`, which grants
--  SELECT only to participants and staff. Someone joining an open group is by
--  definition not a participant yet — so the row they are asking about is
--  invisible to them, the EXISTS finds nothing, and the policy refuses a join it
--  was written to allow. A public group nobody outside it can see is not a
--  public group.
--
--  Both halves of this bug came from the same habit: writing a policy that
--  reads another RLS-protected table and forgetting that the read is filtered
--  too. So the question moves into one `security definer` function that answers
--  it completely, and the policy just calls it.
--
--  What it discloses is deliberately nothing: a boolean about a conversation id
--  the caller already holds. It says "you may join this", not what it is, who is
--  in it, or what was said.
-- ============================================================================

create or replace function public.conversation_is_open_to_join(cid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.conversations c
    where c.id = cid
      and c.kind <> 'direct'          -- never a way into a two-person thread
      and c.join_policy = 'open'
      and c.archived_at is null
      and (
        c.member_limit is null
        or public.conversation_member_count(c.id) < c.member_limit
      )
  );
$$;

/* Same reasoning for the direct-thread case: the creator has to be readable. */
create or replace function public.conversation_is_new_direct_of(cid uuid, uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.conversations c
    where c.id = cid and c.kind = 'direct' and c.created_by = uid
  ) and public.conversation_member_count(cid) < 2;
$$;

revoke all on function public.conversation_is_open_to_join(uuid) from public, anon;
revoke all on function public.conversation_is_new_direct_of(uuid, uuid) from public, anon;
grant execute on function public.conversation_is_open_to_join(uuid) to authenticated;
grant execute on function public.conversation_is_new_direct_of(uuid, uuid) to authenticated;

drop policy if exists p_part_insert on public.conversation_participants;
create policy p_part_insert on public.conversation_participants
  for insert to authenticated
  with check (
    /* An admin or owner of that thread, adding anybody. */
    public.can_manage_conversation(conversation_id)

    /* Joining an open group yourself. */
    or (
      user_id = (select auth.uid())
      and public.conversation_is_open_to_join(conversation_id)
    )

    /* Seating the two people in a direct thread you just created. */
    or public.conversation_is_new_direct_of(conversation_id, (select auth.uid()))
  );

comment on policy p_part_insert on public.conversation_participants is
  'Three cases: an admin adds anyone; you join an open, unarchived, non-full group yourself; the creator of a new direct thread seats its two people. Every lookup goes through a definer function, because a policy that reads an RLS-protected table reads it filtered — which is what broke 0178 and 0179.';
