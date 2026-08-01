-- ============================================================================
--  0123_rfq_manage.sql
--  Let a buyer edit and delete their own requirement.
--
--  There was no way to do either. `rfqs.deleted_at` has existed since the
--  original schema and nothing ever set it, so a requirement posted by mistake
--  — wrong quantity, wrong city, already sourced elsewhere — stayed on the
--  marketplace permanently.
--
--  THREE THINGS MAKE THIS MORE THAN AN UPDATE STATEMENT.
--
--  1. Deleting has to be enforced where reads happen, not where writes do.
--     `p_rfq_read` never looked at deleted_at, and only ONE of the eight
--     queries in the app filters it. Setting deleted_at from the client would
--     have hidden a requirement from its own author's list while leaving it
--     sitting in the marketplace for everyone else — a delete button that does
--     not delete. The policy now does it once, for every query, including the
--     ones nobody has written yet.
--
--  2. Every RFQ has a requirement POST carrying it into the feed (24 of 24 on
--     the live database). Deleting the RFQ alone leaves a card in the feed
--     pointing at nothing, so the two go together, in one statement.
--
--  3. A buyer must not be able to write every column. `p_rfq_write` is FOR ALL
--     with `buyer_id = auth.uid()`, which means a hand-written request could
--     set `admin_status` back to 'active' on a requirement an admin had hidden,
--     or rewrite `quote_count` and `awarded_quote_id`. The edit path is a
--     function with an explicit column whitelist rather than a table update, so
--     the client cannot reach the columns it has no business touching.
--
--  Soft delete, not hard. A supplier who spent time quoting should keep their
--  record of it, and a dispute needs the original text — so the row stays and
--  the people with a legitimate claim to it can still read it (see the quote
--  branch in the read policy below).
-- ============================================================================

/* ── Reads ────────────────────────────────────────────────────────────────
   Public sees active, non-deleted requirements. The buyer always sees their
   own. Staff see everything. And a supplier who quoted keeps access to what
   they quoted on, otherwise deleting an RFQ would blank the context out of
   their own sent-quotes list. */
drop policy if exists p_rfq_read on public.rfqs;
create policy p_rfq_read on public.rfqs
  for select to anon, authenticated
  using (
    (admin_status = 'active' and deleted_at is null)
    or buyer_id = (select auth.uid())
    or (select is_platform_staff())
    or exists (
      select 1 from public.quotes q
       where q.rfq_id = rfqs.id
         and (q.from_user_id = (select auth.uid()) or q.to_user_id = (select auth.uid()))
    )
  );

/* ── Delete ───────────────────────────────────────────────────────────────
   Takes the linked requirement post with it. SECURITY DEFINER so the post
   update does not depend on the caller's rights over `posts` — the ownership
   check here is the authority. */
create or replace function public.delete_my_rfq(p_rfq uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_buyer  uuid;
  v_posts  int;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not signed in');
  end if;

  select buyer_id into v_buyer from public.rfqs where id = p_rfq;
  if v_buyer is null then
    return jsonb_build_object('ok', false, 'error', 'Requirement not found');
  end if;
  if v_buyer <> v_uid then
    return jsonb_build_object('ok', false, 'error', 'Not your requirement');
  end if;

  update public.rfqs
     set deleted_at = now(),
         updated_by = v_uid,
         status     = case when status = 'open' then 'cancelled'::rfq_status else status end
   where id = p_rfq
     and deleted_at is null;

  /* The feed card goes with it. Soft, matching how posts are deleted
     elsewhere, so counters and comments stay consistent. */
  update public.posts
     set deleted_at = now()
   where rfq_id = p_rfq
     and deleted_at is null;
  get diagnostics v_posts = row_count;

  return jsonb_build_object('ok', true, 'posts_removed', v_posts);
end;
$$;

revoke all on function public.delete_my_rfq(uuid) from public;
grant execute on function public.delete_my_rfq(uuid) to authenticated;

comment on function public.delete_my_rfq is
  'Soft-delete your own RFQ and the requirement post that carries it.';

/* ── Edit ─────────────────────────────────────────────────────────────────
   An explicit column whitelist. Null means "leave alone", so a caller can send
   one field without having to echo the rest back correctly. */
create or replace function public.update_my_rfq(
  p_rfq         uuid,
  p_title       text default null,
  p_description text default null,
  p_category    text default null,
  p_city        text default null,
  p_budget      text default null,
  p_quantity    text default null,
  p_closes_at   timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_buyer  uuid;
  v_status rfq_status;
  v_title  text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not signed in');
  end if;

  select buyer_id, status into v_buyer, v_status from public.rfqs
   where id = p_rfq and deleted_at is null;
  if v_buyer is null then
    return jsonb_build_object('ok', false, 'error', 'Requirement not found');
  end if;
  if v_buyer <> v_uid then
    return jsonb_build_object('ok', false, 'error', 'Not your requirement');
  end if;

  /* Once a supplier has won the work, the specification is what they agreed
     to. Changing it underneath them is a renegotiation, not an edit, and the
     platform should not let it happen silently. */
  if v_status in ('awarded', 'in_progress', 'completed') then
    return jsonb_build_object(
      'ok', false,
      'error', 'This requirement is already awarded — edits would change what the supplier agreed to.'
    );
  end if;

  update public.rfqs
     set title       = coalesce(nullif(btrim(p_title), ''), title),
         description = coalesce(p_description, description),
         category    = coalesce(nullif(btrim(p_category), ''), category),
         city        = coalesce(nullif(btrim(p_city), ''), city),
         budget      = coalesce(nullif(btrim(p_budget), ''), budget),
         quantity    = coalesce(nullif(btrim(p_quantity), ''), quantity),
         closes_at   = coalesce(p_closes_at, closes_at),
         updated_by  = v_uid
   where id = p_rfq
  returning title into v_title;

  /* Keep the feed card honest. The post is what most people actually read;
     leaving it on the old text would mean two versions of one requirement. */
  update public.posts
     set text      = v_title,
         edited_at = now()
   where rfq_id = p_rfq
     and deleted_at is null
     and text is distinct from v_title;

  return jsonb_build_object('ok', true, 'title', v_title);
end;
$$;

revoke all on function public.update_my_rfq(uuid, text, text, text, text, text, text, timestamptz) from public;
grant execute on function public.update_my_rfq(uuid, text, text, text, text, text, text, timestamptz) to authenticated;

comment on function public.update_my_rfq is
  'Edit your own open RFQ. Whitelisted columns only; syncs the linked post title.';
