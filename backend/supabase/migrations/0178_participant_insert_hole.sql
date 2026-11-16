-- ============================================================================
--  0178 — Close the participant INSERT hole
--
--  THE BUG, WHICH WAS MINE
--
--  0172 wrote the participant insert policy as an OR of three clauses:
--
--      user_id = auth.uid()
--      or can_manage_conversation(conversation_id)
--      or exists (... c.kind = 'direct')
--
--  The first clause reads as "you may add yourself", and it was completely
--  unqualified. Any signed-in person could insert a row naming themselves and
--  any conversation id, and they were in it — a closed programme channel, a
--  private group, anything. `join_policy` was declared and never consulted.
--
--  The third clause was worse. It had no user restriction at all: for any
--  conversation of kind `direct`, ANY authenticated user could insert ANY user.
--  So anyone could add themselves to any two-person thread on the platform and
--  read it. Direct messages were effectively public to anyone who could guess or
--  list a conversation id.
--
--  Demonstrated before fixing: an outsider added themselves to the closed BOSS
--  announcements channel and the insert succeeded.
--
--  WHAT REPLACES IT
--
--  Three narrow, stated cases, and nothing else:
--
--    · an admin or owner of that thread may add anybody
--    · you may add YOURSELF, but only to a group or channel whose join_policy
--      is actually 'open', that is not archived, and that has room
--    · the creator of a brand-new direct thread may put its two people in it,
--      and only while it still has fewer than two
--
--  Everything else — bulk adds, programme sync, community sync, the importer —
--  already goes through `security definer` functions that check their own
--  permissions, so none of them depend on this policy being loose.
-- ============================================================================

drop policy if exists p_part_insert on public.conversation_participants;
create policy p_part_insert on public.conversation_participants
  for insert to authenticated
  with check (
    /* An admin of the thread adding somebody. */
    public.can_manage_conversation(conversation_id)

    /* Joining an open group yourself. Every condition matters: `kind <>
       'direct'` stops this being a way into a two-person thread, `join_policy`
       is the setting that was being ignored, `archived_at` keeps people out of
       retired threads, and the count enforces the member limit that
       conversation_add_members already respects — otherwise the limit would
       hold for admins and not for self-joins. */
    or (
      user_id = (select auth.uid())
      and exists (
        select 1 from public.conversations c
        where c.id = conversation_id
          and c.kind <> 'direct'
          and c.join_policy = 'open'
          and c.archived_at is null
          and (
            c.member_limit is null
            or (
              select count(*) from public.conversation_participants p
              where p.conversation_id = c.id and p.left_at is null
            ) < c.member_limit
          )
      )
    )

    /* Opening a new direct thread. Restricted to the person who created it, and
       only until both sides are in — so it cannot be used to walk into an
       existing conversation. Threads created before `created_by` existed have
       it null, which means no new participants can be added to them at all.
       That is the correct answer for a formed two-person chat. */
    or (
      exists (
        select 1 from public.conversations c
        where c.id = conversation_id
          and c.kind = 'direct'
          and c.created_by = (select auth.uid())
      )
      and (
        select count(*) from public.conversation_participants p
        where p.conversation_id = conversation_id
      ) < 2
    )
  );

comment on policy p_part_insert on public.conversation_participants is
  'Three cases only: an admin adds anyone; you join an open, unarchived, non-full group yourself; the creator of a new direct thread seats its two people. See 0178.';
