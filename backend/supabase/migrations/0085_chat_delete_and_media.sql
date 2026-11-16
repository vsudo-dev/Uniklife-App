/* ============================================================================
   Chat: delete a whole conversation, and carry real image/file attachments.

   Two gaps this closes.

   1. There was no way to delete a conversation at all. deleteMessageRemote()
      removes one message; nothing removed a thread. So a chat with someone stayed
      in the list forever, and its media stayed on R2 forever with it.

   2. The message `kind` enum was text | quote | invoice | meeting | product |
      card | location | ai — no image, no file. Chat could carry a voice note
      (body.audio_url) but could not carry a photo or a document at all, which is
      why the attach menu only ever offered business cards and quotations.

   ── Delete semantics ────────────────────────────────────────────────────────

   Delete is per-participant and reference counted, NOT a hard delete of shared
   history. Pressing "delete chat" removes the thread for the person who pressed
   it; the other side keeps their copy. That is what every messenger does, and the
   alternative — one tap erasing someone else's history from their own device —
   destroys data belonging to a person who never agreed to it.

   Storage is still reclaimed, just at the correct moment: when the LAST
   participant deletes, nobody can reach the thread any more, so the messages and
   the conversation row are hard-deleted and every media URL in them is queued for
   removal from R2. Nothing is orphaned and nothing is deleted while it is still
   someone's history.

   ── Why a queue rather than deleting R2 inline ──────────────────────────────

   The client cannot be trusted to finish the job (it can be killed mid-request),
   and it is not authorised to do it: the storage function's authorizeDelete()
   only permits a URL that embeds the caller's own uid, so a user could never
   purge media the OTHER person uploaded. Recording the orphaned URLs in a table
   makes the deletion durable and moves authorisation to where it belongs — a row
   in media_gc_queue IS the authorisation, drained by the service role.
   ============================================================================ */

/* ---- 1. Real attachment kinds --------------------------------------------- */

-- Added, not used, in this file: a new enum value cannot be referenced in the
-- same transaction that adds it, and the Management API may wrap this migration.
alter type message_kind add value if not exists 'image';
alter type message_kind add value if not exists 'file';

/* ---- 2. Orphaned media queue --------------------------------------------- */

create table if not exists public.media_gc_queue (
  url         text primary key,
  reason      text not null default 'unknown',
  queued_by   uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  attempts    int not null default 0,
  last_error  text
);

comment on table public.media_gc_queue is
  'R2 objects that are no longer referenced by any row and can be deleted. '
  'Drained by the storage edge function with the service role — presence of a row '
  'is the authorisation to delete, so no per-user ownership check is needed.';

create index if not exists media_gc_queue_created_idx on public.media_gc_queue (created_at);

alter table public.media_gc_queue enable row level security;

-- No policies: only the service role (which bypasses RLS) touches this. Clients
-- must never read it — it is a list of live URLs — nor write it, or they could
-- queue someone else's media for deletion.
revoke all on public.media_gc_queue from anon, authenticated;

/* ---- 3. Extract media URLs from a message body -------------------------- */

/**
 * Every http(s) string anywhere in a message body.
 *
 * Deliberately shape-agnostic: bodies are free-form jsonb and already carry media
 * under different keys depending on age (audio_url for voice notes, url for the
 * new image/file kinds). Keying off specific field names would silently miss the
 * next one somebody adds, leaving objects on R2 with nothing pointing at them.
 *
 * Only R2-hosted URLs are returned. A body can also contain links a user typed or
 * a third-party thumbnail, and queueing those would mean trying to delete
 * somebody else's server.
 */
create or replace function public.chat_body_media_urls(p_body jsonb, p_bases text[])
returns setof text
language sql
immutable
set search_path = ''
as $$
  select distinct v
    from jsonb_each_text(case when jsonb_typeof(p_body) = 'object' then p_body else '{}'::jsonb end) e(k, v)
   where v ~* '^https?://'
     and p_bases is not null
     and exists (select 1 from unnest(p_bases) b where b <> '' and v like b || '%');
$$;

/* ---- 4. Delete a conversation for the caller ---------------------------- */

create or replace function public.delete_conversation_for_me(p_conversation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_left   int;
  v_bases  text[];
  v_queued int := 0;
  v_msgs   int := 0;
begin
  if v_uid is null then
    raise exception 'delete_conversation_for_me: sign in required' using errcode = '42501';
  end if;

  -- Membership is the authorisation. Checked explicitly because this function is
  -- SECURITY DEFINER and therefore bypasses the RLS that would normally do it.
  if not exists (
    select 1 from public.conversation_participants
     where conversation_id = p_conversation_id and user_id = v_uid
  ) then
    raise exception 'delete_conversation_for_me: not a participant' using errcode = '42501';
  end if;

  -- Leave. This alone hides the thread for this user; the peer is untouched.
  delete from public.conversation_participants
   where conversation_id = p_conversation_id and user_id = v_uid;

  select count(*) into v_left from public.conversation_participants
   where conversation_id = p_conversation_id;

  if v_left > 0 then
    return jsonb_build_object('purged', false, 'remaining', v_left, 'queued', 0);
  end if;

  -- Last one out: nobody can reach this thread again, so reclaim it.
  select array_remove(array[
           nullif(btrim(coalesce(s.r2_public_base_url, '')), ''),
           nullif(btrim(coalesce(s.r2_private_base_url, '')), '')
         ], null)
    into v_bases
    from public.storage_settings s
   limit 1;

  with urls as (
    select distinct u
      from public.messages m,
           lateral public.chat_body_media_urls(m.body, coalesce(v_bases, array[]::text[])) u
     where m.conversation_id = p_conversation_id
  )
  insert into public.media_gc_queue (url, reason, queued_by)
  select u, 'conversation_deleted', v_uid from urls
  on conflict (url) do nothing;
  get diagnostics v_queued = row_count;

  delete from public.messages where conversation_id = p_conversation_id;
  get diagnostics v_msgs = row_count;

  delete from public.conversations where id = p_conversation_id;

  return jsonb_build_object(
    'purged', true, 'remaining', 0, 'queued', v_queued, 'messages_deleted', v_msgs
  );
end;
$$;

revoke all on function public.delete_conversation_for_me(uuid) from public, anon;
grant execute on function public.delete_conversation_for_me(uuid) to authenticated;

/* ---- 5. Claim a batch of orphaned media -------------------------------- */

/**
 * Hand the storage function a batch to delete.
 *
 * Rows are returned and their attempt count bumped in one statement, so two
 * concurrent drains cannot both act on the same URL. Rows are removed by
 * media_gc_done() only after R2 confirms, so a failed delete is retried rather
 * than silently dropped.
 */
create or replace function public.media_gc_claim(p_limit int default 40)
returns setof text
language sql
security definer
set search_path = ''
as $$
  update public.media_gc_queue q
     set attempts = q.attempts + 1
   where q.url in (
     select url from public.media_gc_queue
      where attempts < 5
      order by created_at
      limit greatest(1, least(coalesce(p_limit, 40), 100))
      for update skip locked
   )
  returning q.url;
$$;

create or replace function public.media_gc_done(p_urls text[], p_error text default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare v int := 0;
begin
  if p_urls is null or array_length(p_urls, 1) is null then return 0; end if;
  if p_error is null then
    delete from public.media_gc_queue where url = any(p_urls);
    get diagnostics v = row_count;
  else
    update public.media_gc_queue set last_error = left(p_error, 500)
     where url = any(p_urls);
    get diagnostics v = row_count;
  end if;
  return v;
end;
$$;

-- Service role only: these are the privileged half of the purge. `authenticated`
-- is deliberately NOT granted — a user triggering a drain goes through the edge
-- function, which holds the service key.
revoke all on function public.media_gc_claim(int) from public, anon, authenticated;
revoke all on function public.media_gc_done(text[], text) from public, anon, authenticated;
grant execute on function public.media_gc_claim(int) to service_role;
grant execute on function public.media_gc_done(text[], text) to service_role;

/* ---- 6. Indexes for the delete path ------------------------------------ */
create index if not exists messages_conversation_created_idx
  on public.messages (conversation_id, created_at desc);
create index if not exists conv_participants_user_idx
  on public.conversation_participants (user_id);
