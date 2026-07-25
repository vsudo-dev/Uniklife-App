-- Business as a social actor: authored posts, followers that mean something, and
-- conversations owned by the business rather than by whoever answered first.
--
-- STATE BEFORE THIS MIGRATION
--
--   posts            had only author_id -> profiles. There was no such thing as a
--                    business post anywhere in the schema, so "show business posts
--                    in the Following feed" had nothing to select.
--   business_followers  existed since 0032 with working RLS, and NOTHING in either
--                    codebase read or wrote it. Both the web and mobile Follow
--                    buttons were useState(false) plus a toast — they persisted
--                    nothing, so a refresh forgot you had followed.
--   businesses.follower_count  existed with no trigger maintaining it.
--   conversations    had no business concept at all. The business page's Chat
--                    button navigated to the messages tab without opening or
--                    creating anything.

/* ========================= 1. business-authored posts ========================= */

alter table posts
  add column if not exists business_id uuid references businesses(id) on delete cascade;

-- The Following feed filters on this, so it needs to be indexed for the IN (...) it
-- will be given. Partial: the vast majority of posts are personal.
create index if not exists posts_business_idx
  on posts (business_id, created_at desc)
  where business_id is not null;

/**
 * Only a manager of the business may attribute a post to it.
 *
 * Without this a user could POST with any business_id and impersonate a business
 * in its followers' feeds — the client-side "Post as" switch is a convenience, not
 * a control. author_id stays the real human so moderation and deletion still have
 * an accountable person.
 */
drop policy if exists p_post_write on posts;
create policy p_post_write on posts
  for all
  using (
    author_id = (select auth.uid())
    and (business_id is null or is_business_manager(business_id))
  )
  with check (
    author_id = (select auth.uid())
    and (business_id is null or is_business_manager(business_id))
  );

/* ===================== 2. follower_count stays truthful ====================== */

create or replace function public.sync_business_follower_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  bid uuid := coalesce(new.business_id, old.business_id);
begin
  update businesses b
     set follower_count = (
           select count(*) from business_followers f
            where f.business_id = bid and f.kind = 'follower'
         ),
         fan_count = (
           select count(*) from business_followers f
            where f.business_id = bid and f.kind = 'fan'
         )
   where b.id = bid;
  return null;
end;
$$;

drop trigger if exists trg_business_follower_count on business_followers;
create trigger trg_business_follower_count
  after insert or delete or update on business_followers
  for each row execute function public.sync_business_follower_count();

-- Backfill: the column has been drifting since 0032 with no trigger behind it.
update businesses b
   set follower_count = coalesce(f.n, 0)
  from (
    select business_id, count(*) as n
      from business_followers where kind = 'follower' group by business_id
  ) f
 where f.business_id = b.id;

/* ==================== 3. follow / unfollow in one round trip ================== */

/**
 * Toggle follow and return the resulting state.
 *
 * business_followers RLS already permits a user to write their own row, so this is
 * not about permission — it is about atomicity and latency. The client needs
 * "am I following" plus the new count, and doing that as insert-then-select is two
 * round trips (~400ms on mobile data) with a window where the two disagree.
 */
create or replace function public.toggle_business_follow(
  p_business_id uuid,
  p_kind text default 'follower'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid       uuid := auth.uid();
  -- v_ prefix deliberately: a bare "kind" is ambiguous against
  -- business_followers.kind inside the statements below, even when the column side
  -- is qualified. Postgres raises 42702 rather than picking one.
  v_kind    text := coalesce(nullif(btrim(p_kind), ''), 'follower');
  existed   boolean;
  new_count int;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'reason', 'not_authenticated');
  end if;
  if p_business_id is null then
    return jsonb_build_object('ok', false, 'reason', 'missing_business');
  end if;
  if v_kind not in ('follower', 'fan', 'customer', 'partner', 'supplier') then
    return jsonb_build_object('ok', false, 'reason', 'bad_kind');
  end if;
  if not exists (select 1 from businesses where id = p_business_id) then
    return jsonb_build_object('ok', false, 'reason', 'unknown_business');
  end if;

  select exists (
    select 1 from business_followers f
     where f.business_id = p_business_id and f.user_id = uid and f.kind = v_kind
  ) into existed;

  if existed then
    delete from business_followers f
     where f.business_id = p_business_id and f.user_id = uid and f.kind = v_kind;
  else
    insert into business_followers (business_id, user_id, kind)
    values (p_business_id, uid, v_kind)
    on conflict do nothing;
  end if;

  select follower_count into new_count from businesses where id = p_business_id;

  return jsonb_build_object(
    'ok', true,
    'following', not existed,
    'follower_count', coalesce(new_count, 0)
  );
end;
$$;

revoke all on function public.toggle_business_follow(uuid, text) from public, anon;
grant execute on function public.toggle_business_follow(uuid, text) to authenticated;

/* ================== 4. conversations owned by a business ==================== */

alter table conversations
  add column if not exists business_id uuid references businesses(id) on delete set null;

create index if not exists conversations_business_idx
  on conversations (business_id, last_message_at desc)
  where business_id is not null;

/**
 * Access to a conversation: a participant, OR a manager of the business that owns
 * it.
 *
 * The manager branch is what makes a business inbox work — a colleague can pick up
 * a thread they did not start, and access survives the person who answered first
 * leaving the company. SECURITY DEFINER because the participant lookup is itself
 * an RLS-protected table; is_conversation_participant is definer for the same
 * reason.
 */
create or replace function public.can_access_conversation(cid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from conversation_participants p
     where p.conversation_id = cid and p.user_id = auth.uid()
  ) or exists (
    select 1 from conversations c
     where c.id = cid
       and c.business_id is not null
       and is_business_manager(c.business_id)
  );
$$;

revoke all on function public.can_access_conversation(uuid) from public, anon;
grant execute on function public.can_access_conversation(uuid) to authenticated;

drop policy if exists p_conv_read on conversations;
create policy p_conv_read on conversations
  for select using (can_access_conversation(id));

drop policy if exists p_conv_update on conversations;
create policy p_conv_update on conversations
  for update using (can_access_conversation(id))
  with check (can_access_conversation(id));

drop policy if exists p_msg_read on messages;
create policy p_msg_read on messages
  for select using (can_access_conversation(conversation_id));

drop policy if exists p_msg_write on messages;
create policy p_msg_write on messages
  for insert with check (
    sender_id = (select auth.uid()) and can_access_conversation(conversation_id)
  );

drop policy if exists p_part_read on conversation_participants;
create policy p_part_read on conversation_participants
  for select using (can_access_conversation(conversation_id));

drop policy if exists p_part_update_peer on conversation_participants;
create policy p_part_update_peer on conversation_participants
  for update using (can_access_conversation(conversation_id))
  with check (can_access_conversation(conversation_id));

/**
 * Participant inserts.
 *
 * The previous policy read:
 *
 *   exists (select 1 from conversation_participants p
 *            where p.conversation_id = p.conversation_id   -- <- compares to itself
 *              and p.user_id = auth.uid())
 *
 * which is always true for anyone already in any conversation, and it selected from
 * the table its own SELECT policy guards, so attempting an insert raised
 * "infinite recursion detected in policy for relation conversation_participants"
 * — verified against production. Nothing noticed because every real participant
 * insert goes through create_or_get_dm, a SECURITY DEFINER function that bypasses
 * RLS entirely.
 *
 * Replaced with the definer helper, which both terminates and expresses the
 * intended rule: you may add yourself only to a conversation you already have
 * access to, and you may add others only to conversations you can access.
 */
drop policy if exists p_part_insert_peer on conversation_participants;
drop policy if exists p_part_self on conversation_participants;
-- Dropped as well as created so this file can be re-applied; create policy has no
-- IF NOT EXISTS form.
drop policy if exists p_part_insert on conversation_participants;
drop policy if exists p_part_delete on conversation_participants;

create policy p_part_insert on conversation_participants
  for insert with check (can_access_conversation(conversation_id));

create policy p_part_delete on conversation_participants
  for delete using (user_id = (select auth.uid()));

/* ============== 5. open (or reuse) a conversation with a business ============= */

/**
 * Start talking to a business.
 *
 * Definer, matching create_or_get_dm: it has to write participant rows for people
 * other than the caller (every manager of the business), which no client-side
 * policy should ever permit.
 *
 * Idempotent per (caller, business): a second tap reopens the same thread instead
 * of fragmenting the history across duplicates.
 */
create or replace function public.open_business_conversation(p_business_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid     uuid := auth.uid();
  biz     businesses;
  cid     uuid;
begin
  if uid is null then
    raise exception 'Sign in to message this business';
  end if;

  select * into biz from businesses where id = p_business_id;
  if biz.id is null then
    raise exception 'Business not found';
  end if;

  -- A manager messaging their own business would be talking to themselves.
  if is_business_manager(biz.id, uid) then
    raise exception 'This is your own business';
  end if;

  select c.id into cid
    from conversations c
    join conversation_participants p
      on p.conversation_id = c.id and p.user_id = uid
   where c.business_id = biz.id
   order by c.last_message_at desc nulls last
   limit 1;
  if cid is not null then
    return cid;
  end if;

  insert into conversations (is_group, title, business_id)
  values (false, biz.name, biz.id)
  returning id into cid;

  -- The customer.
  insert into conversation_participants (conversation_id, user_id)
  values (cid, uid) on conflict do nothing;

  -- The owner, plus every active manager-grade member. Access is ALSO granted by
  -- can_access_conversation, so a manager added later still sees the thread; these
  -- rows exist so unread counts work per person.
  if biz.owner_id is not null then
    insert into conversation_participants (conversation_id, user_id)
    values (cid, biz.owner_id)
    on conflict do nothing;
  end if;

  insert into conversation_participants (conversation_id, user_id)
  select cid, m.user_id
    from business_members m
   where m.business_id = biz.id
     and m.status = 'active'
     and m.role in ('owner', 'co_owner', 'admin', 'manager')
  on conflict do nothing;

  return cid;
end;
$$;

revoke all on function public.open_business_conversation(uuid) from public, anon;
grant execute on function public.open_business_conversation(uuid) to authenticated;
