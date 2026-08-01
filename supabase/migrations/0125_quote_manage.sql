-- ============================================================================
--  0125_quote_manage.sql
--  Let a supplier revise or withdraw a quotation they sent.
--
--  The other half of 0123. A supplier could send a quotation and then had no
--  way to correct a wrong price or pull it back — the workspace listed it and
--  offered nothing but "view roadmap".
--
--  The database was already half-ready and half-wrong:
--
--  · `p_quote_revise_own` has always allowed UPDATE while status = 'sent', so
--    revision needed no new permission — only a form. It is still routed
--    through a function here, because the policy constrains `from_user_id` and
--    `status` and nothing else: a hand-written request could move a quotation
--    onto a different RFQ by rewriting `rfq_id`, or re-point `to_user_id`.
--
--  · There was no DELETE path at all, and `quotes.deleted_at` was never set.
--
--  TWO THINGS MAKE WITHDRAWAL MORE THAN A DELETE.
--
--  1. `rfqs.quote_count` is maintained by the send path. Removing a quotation
--     without decrementing it leaves the buyer reading "3 quotations" over a
--     list of two — and that number is what they decide from.
--
--  2. `p_quote_read` never looked at deleted_at, so a withdrawn quotation would
--     have stayed visible to the buyer. Fixed at the policy, once, rather than
--     in each of the queries that read quotes.
--
--  Accepted quotations are frozen. At that point it is not an offer any more,
--  it is what both sides agreed to.
-- ============================================================================

/* Withdrawn quotations disappear for both parties. Soft, so the row survives
   for dispute history and for the counters that reference it. */
drop policy if exists p_quote_read on public.quotes;
create policy p_quote_read on public.quotes
  for select to authenticated
  using (
    deleted_at is null
    and (
      (select auth.uid()) = to_user_id
      or (select auth.uid()) = from_user_id
    )
  );

/* ── Withdraw ─────────────────────────────────────────────────────────── */
create or replace function public.withdraw_my_quote(p_quote uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_from   uuid;
  v_status quote_status;
  v_rfq    uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not signed in');
  end if;

  select from_user_id, status, rfq_id
    into v_from, v_status, v_rfq
    from public.quotes
   where id = p_quote and deleted_at is null;

  if v_from is null then
    return jsonb_build_object('ok', false, 'error', 'Quotation not found');
  end if;
  if v_from <> v_uid then
    return jsonb_build_object('ok', false, 'error', 'Not your quotation');
  end if;
  if v_status <> 'sent' then
    return jsonb_build_object(
      'ok', false,
      'error', case
        when v_status = 'accepted'
          then 'This quotation was accepted — it is what you both agreed to.'
        else 'This quotation has already been decided.'
      end
    );
  end if;

  update public.quotes
     set deleted_at = now(),
         updated_by = v_uid
   where id = p_quote;

  /* The buyer decides from this number, so it has to follow the list.
     greatest(...,0) because a counter that has drifted must not go negative. */
  if v_rfq is not null then
    update public.rfqs
       set quote_count = greatest(coalesce(quote_count, 0) - 1, 0)
     where id = v_rfq;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.withdraw_my_quote(uuid) from public;
grant execute on function public.withdraw_my_quote(uuid) to authenticated;

comment on function public.withdraw_my_quote is
  'Withdraw your own quotation while it is still undecided; keeps rfqs.quote_count honest.';

/* ── Revise ───────────────────────────────────────────────────────────── */
create or replace function public.revise_my_quote(
  p_quote       uuid,
  p_item        text default null,
  p_terms       text default null,
  p_total       numeric default null,
  p_lead_time   text default null,
  p_message     text default null,
  p_valid_until timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_from   uuid;
  v_status quote_status;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not signed in');
  end if;

  select from_user_id, status into v_from, v_status
    from public.quotes
   where id = p_quote and deleted_at is null;

  if v_from is null then
    return jsonb_build_object('ok', false, 'error', 'Quotation not found');
  end if;
  if v_from <> v_uid then
    return jsonb_build_object('ok', false, 'error', 'Not your quotation');
  end if;
  if v_status <> 'sent' then
    return jsonb_build_object(
      'ok', false,
      'error', case
        when v_status = 'accepted'
          then 'This quotation was accepted — revising it would change what you both agreed to.'
        else 'This quotation has already been decided.'
      end
    );
  end if;

  if p_total is not null and p_total < 0 then
    return jsonb_build_object('ok', false, 'error', 'Total cannot be negative');
  end if;

  update public.quotes
     set item        = coalesce(nullif(btrim(p_item), ''), item),
         terms       = coalesce(nullif(btrim(p_terms), ''), terms),
         total       = coalesce(p_total, total),
         lead_time   = coalesce(nullif(btrim(p_lead_time), ''), lead_time),
         message     = coalesce(p_message, message),
         valid_until = coalesce(p_valid_until, valid_until),
         updated_by  = v_uid,
         updated_at  = now()
   where id = p_quote;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.revise_my_quote(uuid, text, text, numeric, text, text, timestamptz) from public;
grant execute on function public.revise_my_quote(uuid, text, text, numeric, text, text, timestamptz) to authenticated;

comment on function public.revise_my_quote is
  'Revise your own undecided quotation. Whitelisted columns only.';
