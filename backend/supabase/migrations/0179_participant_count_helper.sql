-- ============================================================================
--  0179 — Count members without re-entering the policy that is counting them
--
--  0178's insert policy enforces the member limit by counting rows in
--  `conversation_participants`. That subquery is itself subject to the policies
--  on `conversation_participants`, so evaluating the policy evaluates the
--  policy: Postgres stops it with `42P17 infinite recursion detected in policy
--  for relation "conversation_participants"`.
--
--  The failure mode is worth naming, because it is not the obvious one. The
--  recursion did not only break joining an open group — it made two of the
--  guard's other tests pass for entirely the wrong reason. "A full group
--  refuses another join" and "an archived group cannot be joined" both reported
--  PASS, because every insert was failing with the recursion error rather than
--  because the rule held. A test that cannot tell a working guard from a broken
--  query is not testing the guard.
--
--  A `security definer` helper reads the count outside RLS, which is safe here:
--  it returns a single integer about a conversation the caller has already
--  named, and reveals nothing a member list would not.
-- ============================================================================

create or replace function public.conversation_member_count(cid uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int
  from public.conversation_participants
  where conversation_id = cid and left_at is null;
$$;

revoke all on function public.conversation_member_count(uuid) from public, anon;
grant execute on function public.conversation_member_count(uuid) to authenticated;

drop policy if exists p_part_insert on public.conversation_participants;
create policy p_part_insert on public.conversation_participants
  for insert to authenticated
  with check (
    public.can_manage_conversation(conversation_id)

    or (
      user_id = (select auth.uid())
      and exists (
        select 1 from public.conversations c
        where c.id = conversation_id
          and c.kind <> 'direct'
          and c.join_policy = 'open'
          and c.archived_at is null
          and (c.member_limit is null
               or public.conversation_member_count(c.id) < c.member_limit)
      )
    )

    or (
      exists (
        select 1 from public.conversations c
        where c.id = conversation_id
          and c.kind = 'direct'
          and c.created_by = (select auth.uid())
      )
      /* Counted through the same helper, for the same reason. */
      and public.conversation_member_count(conversation_id) < 2
    )
  );

comment on policy p_part_insert on public.conversation_participants is
  'Three cases only: an admin adds anyone; you join an open, unarchived, non-full group yourself; the creator of a new direct thread seats its two people. Counts go through conversation_member_count() to avoid recursing into this policy. See 0178, 0179.';
