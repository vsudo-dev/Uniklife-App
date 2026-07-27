/* ============================================================================
   Notifications for the things that actually happen.

   THE BUG

   Exactly one database function inserted a notification: on_connection_changed. So
   the only event on this platform that ever produced one was a connection request.
   Nothing notified you about a message, a new follower, a quote on your RFQ, your
   quote being accepted or declined, or a reaction or comment on your post.

   The notifications table has been carrying a ten-value notice_type enum (connection,
   marketplace, business, event, community, system, security, payment, learning, ai)
   the whole time, so the vocabulary anticipated all of this — only the connection
   path was ever wired. Which is why an active account can sit at zero notifications
   and the screen looks broken rather than empty.

   WHY TRIGGERS AND NOT CLIENT CODE

   A notification is a consequence of a row existing, not of a particular app having
   remembered to send one. Web, the Expo app, the API gateway and the admin console all
   write these tables; putting the logic in one client means the other three silently
   produce nothing. In the database it fires once, for everyone, and cannot be skipped.

   RULES APPLIED THROUGHOUT

   - Never notify yourself. Acting on your own content is not news, and self-notices
     are the fastest way to make the bell worthless.
   - AFTER triggers, and every one swallows its own errors. A failed notification must
     never roll back the message, follow or quote that caused it — the user's actual
     action matters more than telling someone about it.
   - Text is written from the recipient's side ("Raju sent you a message"), matching the
     existing connection notice, because that is what appears in a tray.
   ============================================================================ */

/* ---- helper: insert one notice, safely ----------------------------------- */

create or replace function public.notify_user(
  p_user_id   uuid,
  p_actor_id  uuid,
  p_type      text,
  p_text      text,
  p_entity_type text default null,
  p_entity_id text default null,
  -- Empty array, not null: notifications.actions is NOT NULL, so passing null
  -- fails with 23502 for every notice that has no action buttons — which is most
  -- of them.
  p_actions   text[] default '{}'
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- No self-notices, and no notice without a recipient.
  if p_user_id is null or p_user_id = p_actor_id then
    return;
  end if;

  insert into public.notifications
    (user_id, actor_id, type, text, entity_type, entity_id, actions, read)
  values
    (p_user_id, p_actor_id, p_type::public.notice_type, p_text,
     -- actions is notice_action[] (connect|quote|view|reply|pay|review|chat), not
     -- text[]. Without this cast the insert raises 42804 on every call.
     p_entity_type, p_entity_id, coalesce(p_actions, '{}')::public.notice_action[], false);
exception when others then
  /**
   * Never abort the caller — but never vanish either.
   *
   * A notification must not roll back the message or quote that caused it, so this
   * is caught. The first version ended in a bare `null`, and that swallowed a hard
   * type error (actions text[] vs notice_action[]): every trigger silently inserted
   * nothing while appearing to succeed. A WARNING keeps the caller safe and still
   * puts the reason in the Postgres log.
   */
  raise warning 'notify_user failed for % (%): %', p_user_id, p_type, sqlerrm;
end;
$$;

revoke all on function public.notify_user(uuid, uuid, text, text, text, text, text[]) from public, anon, authenticated;

/** Display name for a user, for notice text. Falls back so text is never "null did X". */
create or replace function public.notify_display_name(p_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(btrim(p.name), ''), nullif(p.handle, ''), 'Someone')
    from public.profiles p where p.id = p_id;
$$;

revoke all on function public.notify_display_name(uuid) from public, anon, authenticated;

/* ---- 1. New message ------------------------------------------------------- */

create or replace function public.trg_notify_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  who text;
begin
  who := public.notify_display_name(new.sender_id);
  -- Every other participant in the thread, so this works for group threads too.
  for r in
    select cp.user_id from public.conversation_participants cp
     where cp.conversation_id = new.conversation_id and cp.user_id <> new.sender_id
  loop
    perform public.notify_user(
      r.user_id, new.sender_id, 'connection',
      who || ' sent you a message',
      'chat', new.conversation_id::text
    );
  end loop;
  return null;
end;
$$;

drop trigger if exists notify_on_message on public.messages;
create trigger notify_on_message
  after insert on public.messages
  for each row execute function public.trg_notify_message();

/* ---- 2. New follower (person) -------------------------------------------- */

create or replace function public.trg_notify_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.notify_user(
    new.following_id, new.follower_id, 'connection',
    public.notify_display_name(new.follower_id) || ' started following you',
    'profile', new.follower_id::text
  );
  return null;
end;
$$;

drop trigger if exists notify_on_follow on public.follows;
create trigger notify_on_follow
  after insert on public.follows
  for each row execute function public.trg_notify_follow();

/* ---- 3. New business follower -------------------------------------------- */

create or replace function public.trg_notify_business_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_name  text;
begin
  select b.owner_id, b.name into v_owner, v_name
    from public.businesses b where b.id = new.business_id;
  perform public.notify_user(
    v_owner, new.user_id, 'business',
    public.notify_display_name(new.user_id) || ' followed ' || coalesce(v_name, 'your business'),
    'business', new.business_id::text
  );
  return null;
end;
$$;

drop trigger if exists notify_on_business_follow on public.business_followers;
create trigger notify_on_business_follow
  after insert on public.business_followers
  for each row execute function public.trg_notify_business_follow();

/* ---- 4. Quote received on your RFQ -------------------------------------- */

create or replace function public.trg_notify_quote()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_buyer uuid;
  v_title text;
begin
  select r.buyer_id, r.title into v_buyer, v_title
    from public.rfqs r where r.id = new.rfq_id;
  perform public.notify_user(
    coalesce(new.to_user_id, v_buyer), new.from_user_id, 'marketplace',
    public.notify_display_name(new.from_user_id) || ' quoted on ' ||
      coalesce(nullif(v_title, ''), 'your requirement'),
    'rfq', new.rfq_id::text, array['view']
  );
  return null;
end;
$$;

drop trigger if exists notify_on_quote on public.quotes;
create trigger notify_on_quote
  after insert on public.quotes
  for each row execute function public.trg_notify_quote();

/* ---- 5. Your quote accepted or declined --------------------------------- */

create or replace function public.trg_notify_quote_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Only on a real transition, or every unrelated column update would re-notify.
  if new.status is not distinct from old.status then
    return null;
  end if;

  if new.status = 'accepted' then
    perform public.notify_user(
      new.from_user_id, new.to_user_id, 'payment',
      'Your quotation ' || coalesce(nullif(new.ref, ''), '') || ' was accepted',
      'quote', new.id::text, array['view']
    );
  elsif new.status = 'declined' then
    perform public.notify_user(
      new.from_user_id, new.to_user_id, 'marketplace',
      'Your quotation was not selected' ||
        case when coalesce(nullif(new.decline_reason, ''), '') <> ''
             then ' — ' || new.decline_reason else '' end,
      'quote', new.id::text
    );
  end if;
  return null;
end;
$$;

drop trigger if exists notify_on_quote_status on public.quotes;
create trigger notify_on_quote_status
  after update of status on public.quotes
  for each row execute function public.trg_notify_quote_status();

/* ---- 6. Reaction on your post ------------------------------------------- */

create or replace function public.trg_notify_reaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_author uuid;
begin
  select p.author_id into v_author from public.posts p
   where p.id = new.post_id and p.deleted_at is null;
  perform public.notify_user(
    v_author, new.user_id, 'community',
    public.notify_display_name(new.user_id) || ' reacted to your post',
    'post', new.post_id::text
  );
  return null;
end;
$$;

drop trigger if exists notify_on_reaction on public.reactions;
create trigger notify_on_reaction
  after insert on public.reactions
  for each row execute function public.trg_notify_reaction();

/* ---- 7. Comment on your post ------------------------------------------- */

create or replace function public.trg_notify_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_author uuid;
begin
  select p.author_id into v_author from public.posts p
   where p.id = new.post_id and p.deleted_at is null;
  perform public.notify_user(
    v_author, new.author_id, 'community',
    public.notify_display_name(new.author_id) || ' commented on your post',
    'post', new.post_id::text
  );
  return null;
end;
$$;

drop trigger if exists notify_on_comment on public.comments;
create trigger notify_on_comment
  after insert on public.comments
  for each row execute function public.trg_notify_comment();

/* ---- realtime delivery -------------------------------------------------- */

/**
 * Full row images for realtime.
 *
 * The table was on REPLICA IDENTITY DEFAULT (primary key only) while `messages` was
 * already FULL. With only the PK in the old-row image, Realtime cannot evaluate the
 * subscriber's RLS or a user_id filter against an UPDATE or DELETE, so a notification
 * being marked read never reaches the client that needs to decrement its badge.
 * INSERT works either way, which is why the bell appeared to half-work.
 */
alter table public.notifications replica identity full;

create index if not exists notifications_user_unread_idx
  on public.notifications (user_id, read, created_at desc);
