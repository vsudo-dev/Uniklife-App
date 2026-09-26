-- ============================================================================
--  0172 — Messaging becomes groups and channels, and stops being about businesses
--
--  WHAT WAS THERE
--
--  Two half-systems. `conversations` + `conversation_participants` + `messages`
--  is the real one: N participants already, unread counts, message kinds, soft
--  delete, realtime. `community_channels` + `community_messages` is a stub —
--  60 channels, 2 messages ever, no unread state, text only.
--
--  Rather than grow the stub or keep both, groups and channels are modelled on
--  the spine that already works. A community channel becomes a conversation
--  that happens to belong to a community, so one inbox, one unread count and
--  one realtime subscription serve every kind of conversation a member has.
--
--  WHAT A CHANNEL IS, IN ONE COLUMN
--
--  The difference between a WhatsApp-style group and a Telegram-style channel
--  is not the member count, the name or the icon: it is who may post.
--  `post_policy` carries it, and `can_post_in_conversation()` enforces it, so a
--  channel cannot become a group because someone forgot a check in one client.
--
--  BUSINESS CHAT COMES OUT, IN TWO STEPS
--
--  `conversations.business_id` let a person message a business, and
--  `can_access_conversation` granted access to anyone managing that business —
--  a second, quieter way into a thread that had nothing to do with
--  participation. That access clause goes here, immediately.
--
--  The COLUMN does not, yet. Both clients still name it in their conversation
--  query, so dropping it now would break messaging the instant this ran, and
--  tie a schema change to a large client rewrite landing in the same second.
--  It is dropped in a later migration once nothing selects it. Two threads use
--  it; both keep their messages and their people and simply become ordinary
--  threads, because deleting someone's conversation to tidy a schema is not a
--  migration, it is a loss.
--
--  CONSENT IS RECORDED, NOT ASSUMED
--
--  Admins will add imported members to programme groups in bulk. Whatever
--  policy is chosen for that, the row records who added whom and on what basis
--  (`added_by`, `join_source`), because "how did I end up in this group" is a
--  question that gets asked, and a system that cannot answer it has to guess.
-- ============================================================================

-- ------------------------------------------------------- what a thread is --

do $$ begin
  create type public.conversation_kind as enum ('direct', 'group', 'channel');
exception when duplicate_object then null; end $$;

alter table public.conversations
  add column if not exists kind public.conversation_kind not null default 'direct',
  add column if not exists slug text,
  add column if not exists description text,
  add column if not exists avatar_url text,
  add column if not exists community_id uuid references public.communities(id) on delete set null,
  /* The cohort this thread belongs to, when it is a programme group. Text
     rather than a foreign key because the five stages live on `profiles` as a
     check-constrained text column, and a second representation of the same
     list is a second thing to keep in step. */
  add column if not exists programme text
    check (programme is null or programme in ('boss', 'ubm', 'msgb', 'sip', 'vkm')),
  /* Who may post. This is the whole difference between a group and a channel. */
  add column if not exists post_policy text not null default 'everyone'
    check (post_policy in ('everyone', 'admins')),
  /* How someone gets in. */
  add column if not exists join_policy text not null default 'invite'
    check (join_policy in ('open', 'invite', 'closed')),
  add column if not exists member_limit integer check (member_limit is null or member_limit > 0),
  add column if not exists created_by uuid references public.profiles(id) on delete set null,
  add column if not exists archived_at timestamptz;

/* A slug is only meaningful for named threads, and it is what the importer
   matches a spreadsheet cell against — so it must be unique where present. */
create unique index if not exists uq_conversations_slug
  on public.conversations (lower(slug)) where slug is not null;

create index if not exists idx_conversations_kind on public.conversations (kind) where archived_at is null;
create index if not exists idx_conversations_community on public.conversations (community_id) where community_id is not null;
create index if not exists idx_conversations_programme on public.conversations (programme) where programme is not null;

/* Carry the old boolean across before it goes. */
update public.conversations set kind = 'group' where is_group is true and kind = 'direct';

comment on column public.conversations.post_policy is
  'everyone = group, admins = broadcast channel. Enforced by can_post_in_conversation().';
comment on column public.conversations.programme is
  'BOSS/UBM/MSGB/SIP/VKM cohort this thread serves, when it is a programme group.';

-- ------------------------------------------------------ who is in a thread --

alter table public.conversation_participants
  add column if not exists role text not null default 'member'
    check (role in ('owner', 'admin', 'member')),
  add column if not exists joined_at timestamptz not null default now(),
  /* A soft leave. Hard-deleting the row loses the fact that they were ever in
     the thread, which is what makes "who saw this message" unanswerable. */
  add column if not exists left_at timestamptz,
  add column if not exists muted_until timestamptz,
  add column if not exists added_by uuid references public.profiles(id) on delete set null,
  /* How this membership came about. Written on every insert so the question
     "why am I in this group" always has an answer. */
  add column if not exists join_source text not null default 'direct'
    check (join_source in ('direct', 'invite', 'link', 'admin', 'import', 'programme', 'community'));

create index if not exists idx_participants_active
  on public.conversation_participants (user_id) where left_at is null;

comment on column public.conversation_participants.join_source is
  'How this person came to be here. "import" and "programme" mean an admin added them in bulk.';

-- --------------------------------------------------- business chat removal --

/* Keep the thread readable after the business link stops meaning anything:
   without a title these two would render as a nameless conversation. The
   column itself is dropped in a later migration, once neither client selects
   it — see the header. */
update public.conversations
set title = coalesce(
      title,
      (select b.name from public.businesses b where b.id = conversations.business_id)
    )
where business_id is not null;

-- ------------------------------------------------------------- access ------

/* Participation is now the only way in. The old function also granted access to
   anyone managing the business a thread belonged to, which was a second door
   into a private conversation. */
create or replace function public.can_access_conversation(cid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.conversation_participants p
    where p.conversation_id = cid
      and p.user_id = (select auth.uid())
      and p.left_at is null
  );
$$;

/* Reading and posting are different rights, and a channel is precisely a
   thread where most people have the first and not the second. */
create or replace function public.can_post_in_conversation(cid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.conversation_participants p
    join public.conversations c on c.id = p.conversation_id
    where p.conversation_id = cid
      and p.user_id = (select auth.uid())
      and p.left_at is null
      and c.archived_at is null
      and (c.post_policy = 'everyone' or p.role in ('owner', 'admin'))
  );
$$;

/* Who may change the thread itself — rename it, set the topic, add people. */
create or replace function public.can_manage_conversation(cid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.conversation_participants p
    where p.conversation_id = cid
      and p.user_id = (select auth.uid())
      and p.left_at is null
      and p.role in ('owner', 'admin')
  ) or (select public.is_platform_staff());
$$;

revoke all on function public.can_access_conversation(uuid) from public, anon;
revoke all on function public.can_post_in_conversation(uuid) from public, anon;
revoke all on function public.can_manage_conversation(uuid) from public, anon;
grant execute on function public.can_access_conversation(uuid) to authenticated;
grant execute on function public.can_post_in_conversation(uuid) to authenticated;
grant execute on function public.can_manage_conversation(uuid) to authenticated;

-- --------------------------------------------------------------- policies --

drop policy if exists p_msg_write on public.messages;
create policy p_msg_write on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.can_post_in_conversation(conversation_id)
  );

drop policy if exists p_conv_update on public.conversations;
create policy p_conv_update on public.conversations
  for update to authenticated
  using (public.can_manage_conversation(id))
  with check (public.can_manage_conversation(id));

/* Adding people is an admin act in a group or channel, and an ordinary act
   when starting a direct thread. */
drop policy if exists p_part_insert on public.conversation_participants;
create policy p_part_insert on public.conversation_participants
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    or public.can_manage_conversation(conversation_id)
    or exists (
      select 1 from public.conversations c
      where c.id = conversation_id and c.kind = 'direct'
    )
  );

/* Leaving is yours; removing someone else is an admin act. Both are updates,
   because a membership is retired rather than deleted. */
drop policy if exists p_part_update_peer on public.conversation_participants;
create policy p_part_update_peer on public.conversation_participants
  for update to authenticated
  using (user_id = (select auth.uid()) or public.can_manage_conversation(conversation_id))
  with check (user_id = (select auth.uid()) or public.can_manage_conversation(conversation_id));

-- ------------------------------------------------------------- realtime ----

alter table public.conversations              replica identity full;
alter table public.conversation_participants  replica identity full;

do $$
declare t text;
begin
  foreach t in array array['conversations', 'conversation_participants', 'messages'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
