-- 0053_rfq_lifecycle.sql
-- ===========================================================================
-- Requirement → Quotation → Award → Work → Complete → Rate, plus product
-- enquiries routed to the business workspace (IndiaMART-style).
--
-- Builds on what already exists — rfqs, quotes, conversations/messages
-- (message_kind already has 'quote'), reviews. No parallel architecture:
-- quotations are `quotes` rows that ALSO post a kind='quote' chat message via
-- the existing create_or_get_dm + messaging tables, so a quotation lands in
-- Messages automatically.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Lifecycle stages. rfq_status was open|closed|awarded — add the working
--    stages so a requirement can run all the way to completion.
--    (PG15+ allows ADD VALUE in a transaction as long as it isn't used here.)
-- ---------------------------------------------------------------------------
alter type rfq_status add value if not exists 'in_progress';
alter type rfq_status add value if not exists 'completed';
alter type rfq_status add value if not exists 'cancelled';

-- ---------------------------------------------------------------------------
-- 2. Quotations — link each quote to its chat thread and the awarding trail.
-- ---------------------------------------------------------------------------
alter table public.quotes
  add column if not exists conversation_id uuid references public.conversations(id) on delete set null,
  add column if not exists message text not null default '',
  add column if not exists currency text not null default 'INR',
  add column if not exists valid_until timestamptz,
  add column if not exists accepted_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists quotes_rfq_idx on public.quotes (rfq_id, status);
create index if not exists quotes_from_user_idx on public.quotes (from_user_id);

-- Award trail on the requirement itself.
alter table public.rfqs
  add column if not exists awarded_quote_id uuid references public.quotes(id) on delete set null,
  add column if not exists awarded_at timestamptz,
  add column if not exists completed_at timestamptz,
  add column if not exists description text not null default '';

-- ---------------------------------------------------------------------------
-- 3. Product enquiries — "Get quote" on a product goes to the seller's
--    business workspace AND opens a chat thread.
-- ---------------------------------------------------------------------------
create table if not exists public.product_enquiries (
  id              uuid primary key default gen_random_uuid(),
  product_id      uuid references public.products(id) on delete set null,
  business_id     uuid not null references public.businesses(id) on delete cascade,
  from_user_id    uuid not null references public.profiles(id) on delete cascade,
  quantity        text not null default '',
  message         text not null default '',
  status          text not null default 'new'
                  check (status in ('new','responded','quoted','closed')),
  conversation_id uuid references public.conversations(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists product_enquiries_biz_idx
  on public.product_enquiries (business_id, status, created_at desc);

-- ---------------------------------------------------------------------------
-- 4. Service rating — buyer rates the awarded supplier once work completes.
-- ---------------------------------------------------------------------------
create table if not exists public.rfq_reviews (
  id           uuid primary key default gen_random_uuid(),
  rfq_id       uuid not null references public.rfqs(id) on delete cascade,
  rater_id     uuid not null references public.profiles(id) on delete cascade,
  supplier_user_id uuid references public.profiles(id) on delete set null,
  supplier_business_id uuid references public.businesses(id) on delete set null,
  rating       int not null check (rating between 1 and 5),
  comment      text not null default '',
  created_at   timestamptz not null default now(),
  unique (rfq_id, rater_id)
);
create index if not exists rfq_reviews_supplier_idx
  on public.rfq_reviews (supplier_business_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 5. RLS
-- ---------------------------------------------------------------------------
alter table public.product_enquiries enable row level security;
alter table public.rfq_reviews       enable row level security;

-- Enquiries: the sender and the receiving business (owner/member) can read.
drop policy if exists p_prod_enq_read on public.product_enquiries;
create policy p_prod_enq_read on public.product_enquiries for select to authenticated
  using (
    from_user_id = auth.uid()
    or public.is_platform_staff()
    or exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid())
    or exists (select 1 from public.business_members m where m.business_id = business_id and m.user_id = auth.uid())
  );
-- Writes go through the RPC (service role); the business side may update status.
drop policy if exists p_prod_enq_update on public.product_enquiries;
create policy p_prod_enq_update on public.product_enquiries for update to authenticated
  using (
    public.is_platform_staff()
    or exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid())
    or exists (select 1 from public.business_members m where m.business_id = business_id and m.user_id = auth.uid())
  );

drop policy if exists p_rfq_reviews_read on public.rfq_reviews;
create policy p_rfq_reviews_read on public.rfq_reviews for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------
-- 6. send_quote — quote a requirement. Creates the quote, opens/【reuses】the DM
--    with the buyer, posts a kind='quote' message so it shows up in Messages,
--    and bumps quote_count. Returns the quote + conversation.
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 7. accept_quote — only the buyer. Awards the requirement, declines the rest,
--    and notifies the winning supplier in the same thread.
-- ---------------------------------------------------------------------------
create or replace function public.accept_quote(p_quote_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_quote public.quotes;
  v_rfq public.rfqs;
begin
  if me is null then raise exception 'Not authenticated'; end if;

  select * into v_quote from public.quotes where id = p_quote_id;
  if not found then raise exception 'Quotation not found'; end if;

  select * into v_rfq from public.rfqs where id = v_quote.rfq_id;
  if not found then raise exception 'Requirement not found'; end if;
  if v_rfq.buyer_id <> me then raise exception 'Only the buyer can accept a quotation'; end if;
  if v_rfq.status not in ('open') then raise exception 'This requirement is already awarded'; end if;

  update public.quotes
     set status = 'accepted', accepted_at = now(), updated_at = now()
   where id = p_quote_id;

  update public.quotes
     set status = 'declined', updated_at = now()
   where rfq_id = v_quote.rfq_id and id <> p_quote_id and status = 'sent';

  update public.rfqs
     set status = 'awarded', awarded_quote_id = p_quote_id, awarded_at = now()
   where id = v_quote.rfq_id;

  if v_quote.conversation_id is not null then
    perform public.send_chat_message(
      v_quote.conversation_id,
      'text'::message_kind,
      jsonb_build_object('text',
        'Quotation ' || v_quote.ref || ' accepted — the requirement "' ||
        v_rfq.title || '" is awarded to you. You can start work.')
    );
  end if;

  return jsonb_build_object('rfq_id', v_quote.rfq_id, 'status', 'awarded', 'quote_id', p_quote_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. set_rfq_stage — move awarded → in_progress → completed. Buyer or the
--    awarded supplier may advance it; both see the update in the thread.
-- ---------------------------------------------------------------------------
create or replace function public.set_rfq_stage(p_rfq_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_rfq public.rfqs;
  v_quote public.quotes;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if p_status not in ('in_progress','completed','cancelled') then
    raise exception 'Unsupported stage';
  end if;

  select * into v_rfq from public.rfqs where id = p_rfq_id;
  if not found then raise exception 'Requirement not found'; end if;

  select * into v_quote from public.quotes where id = v_rfq.awarded_quote_id;

  if v_rfq.buyer_id <> me and coalesce(v_quote.from_user_id, '00000000-0000-0000-0000-000000000000'::uuid) <> me then
    raise exception 'Only the buyer or the awarded supplier can update this';
  end if;
  if v_rfq.status not in ('awarded','in_progress') then
    raise exception 'Requirement is not in an active stage';
  end if;

  update public.rfqs
     set status = p_status::rfq_status,
         completed_at = case when p_status = 'completed' then now() else completed_at end
   where id = p_rfq_id;

  if v_quote.conversation_id is not null then
    perform public.send_chat_message(
      v_quote.conversation_id,
      'text'::message_kind,
      jsonb_build_object('text',
        case p_status
          when 'in_progress' then 'Work started on "' || v_rfq.title || '".'
          when 'completed'   then 'Work completed on "' || v_rfq.title || '". Please rate the service.'
          else 'The requirement "' || v_rfq.title || '" was cancelled.'
        end)
    );
  end if;

  return jsonb_build_object('rfq_id', p_rfq_id, 'status', p_status);
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. submit_rfq_review — buyer rates the supplier after completion (once).
--    Feeds the supplier business's aggregate rating.
-- ---------------------------------------------------------------------------
create or replace function public.submit_rfq_review(
  p_rfq_id uuid,
  p_rating int,
  p_comment text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_rfq public.rfqs;
  v_quote public.quotes;
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'Rating must be between 1 and 5';
  end if;

  select * into v_rfq from public.rfqs where id = p_rfq_id;
  if not found then raise exception 'Requirement not found'; end if;
  if v_rfq.buyer_id <> me then raise exception 'Only the buyer can rate this service'; end if;
  if v_rfq.status <> 'completed' then raise exception 'You can rate once the work is completed'; end if;

  select * into v_quote from public.quotes where id = v_rfq.awarded_quote_id;

  insert into public.rfq_reviews (rfq_id, rater_id, supplier_user_id, supplier_business_id, rating, comment)
  values (p_rfq_id, me, v_quote.from_user_id, v_quote.from_business_id, p_rating, coalesce(p_comment,''))
  on conflict (rfq_id, rater_id) do update
    set rating = excluded.rating, comment = excluded.comment;

  -- Roll the supplier business's average rating forward.
  if v_quote.from_business_id is not null then
    update public.businesses b
       set rating = sub.avg_rating
      from (
        select round(avg(rating)::numeric, 1) as avg_rating
        from public.rfq_reviews where supplier_business_id = v_quote.from_business_id
      ) sub
     where b.id = v_quote.from_business_id;
  end if;

  return jsonb_build_object('rfq_id', p_rfq_id, 'rating', p_rating);
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. create_product_enquiry — "Get quote" on a product. Records the enquiry
--     for the seller's workspace AND opens a chat thread with a product card.
-- ---------------------------------------------------------------------------
create or replace function public.create_product_enquiry(
  p_product_id uuid,
  p_quantity text default '',
  p_message text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_prod public.products;
  v_owner uuid;
  v_conv uuid;
  v_enq public.product_enquiries;
begin
  if me is null then raise exception 'Not authenticated'; end if;

  select * into v_prod from public.products where id = p_product_id;
  if not found then raise exception 'Product not found'; end if;

  select owner_id into v_owner from public.businesses where id = v_prod.business_id;
  if v_owner is null then raise exception 'Seller not available'; end if;
  if v_owner = me then raise exception 'This is your own product'; end if;

  v_conv := public.create_or_get_dm(v_owner);

  insert into public.product_enquiries
    (product_id, business_id, from_user_id, quantity, message, conversation_id)
  values
    (p_product_id, v_prod.business_id, me, coalesce(p_quantity,''), coalesce(p_message,''), v_conv)
  returning * into v_enq;

  perform public.send_chat_message(
    v_conv,
    'product'::message_kind,
    jsonb_build_object(
      'enquiry_id', v_enq.id,
      'product_id', p_product_id,
      'title', v_prod.title,
      'price', v_prod.price,
      'currency', v_prod.currency,
      'qty', coalesce(p_quantity,''),
      'note', coalesce(p_message,'')
    )
  );

  return jsonb_build_object('enquiry_id', v_enq.id, 'conversation_id', v_conv);
end;
$$;

grant execute on function public.send_quote(uuid, text, numeric, text, text, text, uuid, timestamptz) to authenticated;
grant execute on function public.accept_quote(uuid) to authenticated;
grant execute on function public.set_rfq_stage(uuid, text) to authenticated;
grant execute on function public.submit_rfq_review(uuid, int, text) to authenticated;
grant execute on function public.create_product_enquiry(uuid, text, text) to authenticated;
