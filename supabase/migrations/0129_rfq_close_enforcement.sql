-- Expired requirements must stop accepting quotations.
--
-- send_quote checked `status <> 'open'` and nothing else. Nothing moves a row
-- out of 'open' when its closing date passes — there is no job, no trigger, no
-- cron — so an RFQ that closed in March was still `status = 'open'` in August
-- and still accepted quotes.
--
-- That is a promise broken in both directions. A buyer who set a closing date
-- keeps receiving quotations they have stopped reading, and a supplier spends
-- real effort pricing work that was awarded months ago and is never told why
-- nobody replied.
--
-- Enforced HERE rather than only in the apps because this is a SECURITY DEFINER
-- RPC callable by anyone with a session. Client-side gating is a courtesy to
-- the person using the UI; it is not a rule. Two clients (web and Expo) plus a
-- public API make "every caller remembers to check" an assumption that fails
-- the first time somebody writes a third one.
--
-- Deliberately NOT flipping expired rows to 'closed' in a sweep. `status` is
-- the buyer's declared intent — they closed it, awarded it, cancelled it —
-- while expiry is a fact derivable from closes_at at any moment. Overwriting
-- the first with the second loses the distinction, and a buyer who extends a
-- deadline would find their requirement had been closed behind their back.
-- Derive, don't mutate.

create or replace function public.send_quote(
  p_rfq_id uuid,
  p_item text,
  p_total numeric,
  p_lead_time text default '',
  p_terms text default '',
  p_message text default '',
  p_business_id uuid default null,
  p_valid_until timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_rfq public.rfqs;
  v_conv uuid;
  v_quote public.quotes;
  v_ref text;
begin
  if me is null then raise exception 'Not authenticated'; end if;

  select * into v_rfq from public.rfqs where id = p_rfq_id and deleted_at is null;
  if not found then raise exception 'Requirement not found'; end if;
  if v_rfq.buyer_id = me then raise exception 'You cannot quote your own requirement'; end if;
  if v_rfq.status <> 'open' then raise exception 'This requirement is no longer open'; end if;

  -- The new rule. A null closes_at means the buyer left it open-ended, which is
  -- a valid choice and stays quotable.
  if v_rfq.closes_at is not null and v_rfq.closes_at < now() then
    raise exception 'This requirement closed on %', to_char(v_rfq.closes_at, 'DD Mon YYYY');
  end if;

  if coalesce(p_total, 0) <= 0 then raise exception 'Enter a valid quote amount'; end if;

  -- One live quote per supplier per requirement — re-quoting replaces it.
  delete from public.quotes
   where rfq_id = p_rfq_id and from_user_id = me and status = 'sent';

  v_ref := 'Q-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  v_conv := public.create_or_get_dm(v_rfq.buyer_id);

  insert into public.quotes (
    rfq_id, from_business_id, from_user_id, to_user_id, ref, item, terms,
    total, lead_time, status, conversation_id, message, valid_until
  ) values (
    p_rfq_id, p_business_id, me, v_rfq.buyer_id, v_ref, p_item, p_terms,
    p_total, p_lead_time, 'sent', v_conv, coalesce(p_message, ''), p_valid_until
  ) returning * into v_quote;

  -- Land it in Messages as a quote card (message_kind already supports 'quote').
  perform public.send_chat_message(
    v_conv,
    'quote'::message_kind,
    jsonb_build_object(
      'quote_id', v_quote.id,
      'rfq_id', p_rfq_id,
      'ref', v_ref,
      'item', p_item,
      'terms', p_terms,
      'total', p_total,
      'currency', v_quote.currency,
      'lead', p_lead_time,
      'note', coalesce(p_message, ''),
      'rfq_title', v_rfq.title
    )
  );

  update public.rfqs
     set quote_count = coalesce(quote_count, 0) + 1
   where id = p_rfq_id;

  return jsonb_build_object(
    'quote_id', v_quote.id, 'ref', v_ref, 'conversation_id', v_conv
  );
end;
$$;
