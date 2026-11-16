-- ============================================================================
--  0232 — stop announcing memberships nobody chose
--
--  THE PROBLEM
--
--  `tg_conversation_membership_note` writes a system note into the room on
--  every membership insert. For a group somebody was invited to, that is the
--  point: "Priya added Ravi" is real, useful context.
--
--  For the level channels it is noise, and a lot of it. A member does not join
--  "BOSS announcements" — they are placed in it because of their level, by the
--  importer or by the programme trigger. So each placement wrote
--  "<name> was added by the Uniklife team" into an announcements channel that
--  exists to carry announcements. The BOSS channel had 2 members and a column
--  of these notes above the only real post.
--
--  It was about to get much worse. The bulk import creates one membership per
--  member, so the 5,000-member import now being prepared would have written
--  **5,000 system messages into the level channels**, burying every real
--  announcement under them, with no way to clear them from the product.
--
--  THE RULE
--
--  A membership note is worth writing when the membership was a social act.
--  Two things say it was not:
--
--    · The room is a channel. Every channel is `post_policy = 'admins'` — a
--      broadcast surface, not a conversation. Arrivals are not news there.
--    · The join was automatic: `import`, `programme` or `community` placement,
--      as opposed to somebody adding somebody.
--
--  Either one now suppresses the note. Group chats are untouched, including
--  "X added Y", "X left" and "X rejoined", which is where the feature earns
--  its keep.
--
--  The 88 notes already written are deleted below. They are machine-written
--  notes about placements, not anyone's words, and nothing references them.
-- ============================================================================

begin;

create or replace function public.tg_conversation_membership_note()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text;
  v_who   text;
  v_body  text;
  v_kind  text;
begin
  select c.kind::text into v_kind
    from public.conversations c
   where c.id = coalesce(new.conversation_id, old.conversation_id);

  -- A one-to-one thread needs no announcement; it is two people who chose to
  -- talk. A channel needs none either: it is a broadcast surface whose members
  -- were placed there by their level, and an arrival is not an announcement.
  if v_kind in ('direct', 'channel') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- Nor does the creator announcing themselves.
    if new.role = 'owner' and new.added_by = new.user_id then
      return new;
    end if;

    -- Automatic placement is not a social act, so it is not worth a note even
    -- in a group. This is the case that produced the flood.
    if coalesce(new.join_source, '') in ('import', 'programme', 'community') then
      return new;
    end if;

    select coalesce(name, handle, 'Someone') into v_who
      from public.profiles where id = new.user_id;
    select coalesce(name, handle, 'An admin') into v_actor
      from public.profiles where id = coalesce(new.added_by, auth.uid());

    v_body := case
      when new.added_by is not null and new.added_by <> new.user_id
        then format('%s added %s', v_actor, v_who)
      else format('%s joined', v_who)
    end;

  elsif tg_op = 'UPDATE' and old.left_at is null and new.left_at is not null then
    select coalesce(name, handle, 'Someone') into v_who
      from public.profiles where id = new.user_id;
    v_body := format('%s left', v_who);

  elsif tg_op = 'UPDATE' and old.left_at is not null and new.left_at is null then
    select coalesce(name, handle, 'Someone') into v_who
      from public.profiles where id = new.user_id;
    v_body := format('%s rejoined', v_who);

  else
    return new;
  end if;

  insert into public.messages (conversation_id, sender_id, kind, body)
  values (new.conversation_id, null, 'system', jsonb_build_object('text', v_body));

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
--  Clear what was already written.
--
--  Scoped to system notes only: `sender_id is null and kind = 'system'` is a
--  row the trigger wrote, never a person's message. Two shapes go:
--  the "added by the Uniklife team" notes wherever they landed, and every
--  membership note sitting in a channel.
-- ---------------------------------------------------------------------------

delete from public.messages m
 where m.kind = 'system'
   and m.sender_id is null
   and (
     m.body->>'text' like '%was added by the Uniklife team%'
     or (
       exists (
         select 1 from public.conversations c
          where c.id = m.conversation_id and c.kind::text = 'channel'
       )
       and (
         m.body->>'text' like '% joined'
         or m.body->>'text' like '% left'
         or m.body->>'text' like '% rejoined'
         or m.body->>'text' like '% added %'
       )
     )
   );

commit;
