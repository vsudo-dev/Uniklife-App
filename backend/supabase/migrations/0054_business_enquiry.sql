-- 0054_business_enquiry.sql
-- ---------------------------------------------------------------------------
-- Business-level enquiries. "Request a quote" from a business profile or a
-- business card has no specific product, so this mirrors create_product_enquiry
-- with product_id left null — the seller still sees it in workspace → Enquiries
-- and still gets a chat thread. product_enquiries.product_id is already
-- nullable, so no schema change is needed.
-- ---------------------------------------------------------------------------

create or replace function public.create_business_enquiry(
  p_business_id uuid,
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
  v_owner uuid;
  v_name text;
  v_conv uuid;
  v_enq public.product_enquiries;
begin
  if me is null then raise exception 'Not authenticated'; end if;

  select owner_id, name into v_owner, v_name
    from public.businesses where id = p_business_id;
  if v_owner is null then raise exception 'Business not available'; end if;
  if v_owner = me then raise exception 'This is your own business'; end if;

  v_conv := public.create_or_get_dm(v_owner);

  insert into public.product_enquiries
    (product_id, business_id, from_user_id, quantity, message, conversation_id)
  values
    (null, p_business_id, me, coalesce(p_quantity, ''), coalesce(p_message, ''), v_conv)
  returning * into v_enq;

  perform public.send_chat_message(
    v_conv,
    'text'::message_kind,
    jsonb_build_object('text',
      'New enquiry' ||
      case when coalesce(p_quantity,'') <> '' then ' · Qty: ' || p_quantity else '' end ||
      case when coalesce(p_message,'') <> '' then E'\n' || p_message else '' end)
  );

  return jsonb_build_object('enquiry_id', v_enq.id, 'conversation_id', v_conv);
end;
$$;

grant execute on function public.create_business_enquiry(uuid, text, text) to authenticated;
