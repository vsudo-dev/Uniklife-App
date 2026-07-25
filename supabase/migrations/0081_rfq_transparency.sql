-- RFQ transparency: decline reasons, and quotes that cannot be rewritten.
--
-- TWO INTEGRITY HOLES FOUND WHILE BUILDING THIS, both verified against production
-- as real non-staff users inside a rolled-back transaction:
--
--   quotes UPDATE (p_quote_upd) had USING but NO WITH CHECK. Postgres then applies
--   USING as the check, and USING was
--     auth.uid() = to_user_id OR auth.uid() = from_user_id
--   so EITHER party could rewrite ANY column:
--
--     * a seller could set their own quote to status='accepted'  -> confirmed
--       (fabricates a won deal that the buyer never agreed to)
--     * a seller could change total from 1000 to 999999 after sending -> confirmed
--       (rewrites the price the buyer already saw)
--
--   Strangers were correctly blocked, so this was specifically the "either party
--   may edit everything" problem created by the missing WITH CHECK.
--
-- That matters directly for this feature: status tracking and a quote history are
-- worthless if either side can edit them after the fact.

/* ===================== 1. why a quote was declined ===================== */

alter table public.quotes
  add column if not exists decline_reason text,
  add column if not exists declined_at timestamptz;

-- The seller reads this on their own quote. quotes SELECT already allows
-- from_user_id = auth.uid(), so no policy change is needed for them to see it.
comment on column public.quotes.decline_reason is
  'Buyer-supplied reason, shown to the seller so a lost quote is instructive rather than silent.';

/* ============== 2. a quote is a record, not an editable draft ============== */

/**
 * Seller may revise their own quote ONLY while it is still pending.
 *
 * with check pins status to 'sent', so the seller can correct the item, total,
 * lead time or terms before the buyer decides, but cannot move the status at all.
 * Every status transition goes through a SECURITY DEFINER RPC that checks who is
 * entitled to make it (accept_quote already did; decline_quote is added below).
 *
 * The buyer gets no direct UPDATE: they act through those RPCs, which also update
 * the RFQ and the sibling quotes atomically.
 */
drop policy if exists p_quote_upd on quotes;

drop policy if exists p_quote_revise_own on quotes;
create policy p_quote_revise_own on quotes
  for update
  using (from_user_id = (select auth.uid()) and status = 'sent')
  with check (from_user_id = (select auth.uid()) and status = 'sent');

-- Staff keep a moderation path.
drop policy if exists p_quote_staff_update on quotes;
create policy p_quote_staff_update on quotes
  for update
  using ((select is_platform_staff()))
  with check ((select is_platform_staff()));

/* ==================== 3. decline with a reason ==================== */

/**
 * Buyer declines a quotation, and says why.
 *
 * Definer for the same reason accept_quote is: only the RFQ's buyer may do it, and
 * that fact lives on the rfqs row rather than on the quote, so the check cannot be
 * expressed as a row policy on quotes alone.
 *
 * The reason is the point of the feature — a seller whose quote is rejected
 * currently learns nothing, so they cannot price better next time.
 */
create or replace function public.decline_quote(
  p_quote_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me      uuid := auth.uid();
  v_quote public.quotes;
  v_rfq   public.rfqs;
  v_text  text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_quote from public.quotes where id = p_quote_id;
  if not found then
    raise exception 'Quotation not found';
  end if;

  select * into v_rfq from public.rfqs where id = v_quote.rfq_id;
  if not found then
    raise exception 'Requirement not found';
  end if;
  if v_rfq.buyer_id <> me then
    raise exception 'Only the buyer can decline a quotation';
  end if;
  if v_quote.status = 'accepted' then
    raise exception 'This quotation was already accepted';
  end if;

  update public.quotes
     set status = 'declined',
         declined_at = now(),
         decline_reason = coalesce(v_text, decline_reason),
         updated_at = now()
   where id = p_quote_id;

  return jsonb_build_object(
    'ok', true,
    'quote_id', p_quote_id,
    'rfq_id', v_rfq.id,
    'reason', v_text
  );
end;
$$;

revoke all on function public.decline_quote(uuid, text) from public, anon;
grant execute on function public.decline_quote(uuid, text) to authenticated;

/**
 * accept_quote auto-declines the losing quotes. Give those a reason, so a seller
 * sees "Another quotation was accepted" rather than a bare declined status with no
 * explanation — which reads like being ignored.
 *
 * Deliberately a targeted UPDATE of that one statement rather than a rewrite of the
 * function: the original also posts a chat message to the winning seller and returns
 * { rfq_id, status, quote_id }, which src/lib/rfq.ts reads as data.rfq_id. Replacing
 * the whole body silently dropped both. It also referenced rfqs.updated_at, which
 * does not exist — 0053 added updated_at to quotes, not rfqs.
 */
do $do$
declare
  v_src text;
begin
  select pg_get_functiondef(p.oid) into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'accept_quote'
   limit 1;

  if v_src is null then
    raise notice 'accept_quote not found — skipping decline-reason patch';
    return;
  end if;

  -- Only touch the sibling-decline statement.
  if position('Another quotation was accepted' in v_src) > 0 then
    raise notice 'accept_quote already records a decline reason';
    return;
  end if;

  v_src := replace(
    v_src,
    'set status = ''declined'', updated_at = now()',
    'set status = ''declined'', declined_at = now(), decline_reason = coalesce(decline_reason, ''Another quotation was accepted''), updated_at = now()'
  );
  execute v_src;
end
$do$;

/* ============ 4. buyer identity on an RFQ is readable ============ */

-- The feed and marketplace need "who posted this, and when". rfqs.buyer_id already
-- exists; this index is for the workspace views that list a buyer's own RFQs and
-- the quotes against them.
create index if not exists rfqs_buyer_created_idx on public.rfqs (buyer_id, created_at desc);
create index if not exists quotes_rfq_status_idx on public.quotes (rfq_id, status);
create index if not exists quotes_from_user_idx on public.quotes (from_user_id, created_at desc);
