-- ============================================================================
--  0168 — Let a partner see their own clicks
--
--  `affiliate_clicks` is readable by staff only, which is right: the rows carry
--  a visitor key and a referrer, and one partner has no business reading
--  another's traffic. But the consequence was that the portal could show a
--  partner what they had EARNED and never what they had SENT.
--
--  That is the difference between a dashboard and a receipt. Without clicks a
--  partner cannot tell the two failures apart — nobody is opening my link, or
--  people open it and do not buy — and those have opposite fixes. The research
--  lists this pair as the thing affiliate dashboards live on.
--
--  So: an aggregate, scoped to the caller, returning counts and never rows.
--  No visitor keys, no referrers, no timestamps that could be lined up against
--  a buyer. A partner learns how their own links are performing and nothing
--  about who clicked them.
-- ============================================================================

create or replace function public.affiliate_my_stats()
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_partner uuid;
  v_out     jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in first');
  end if;

  select id into v_partner from public.affiliate_partners where user_id = v_uid;
  if v_partner is null then
    return jsonb_build_object('ok', true, 'clicks_total', 0, 'by_offer', '{}'::jsonb);
  end if;

  select jsonb_build_object(
    'ok', true,
    'clicks_total', coalesce((
      select count(*) from public.affiliate_clicks where partner_id = v_partner
    ), 0),
    'clicks_30d', coalesce((
      select count(*) from public.affiliate_clicks
      where partner_id = v_partner and created_at > now() - interval '30 days'
    ), 0),
    /* Keyed by offer id so the portal can put a number on the card the partner
       is already looking at, rather than in a table somewhere else. */
    'by_offer', coalesce((
      select jsonb_object_agg(offer_id::text, n)
      from (
        select offer_id, count(*) as n
        from public.affiliate_clicks
        where partner_id = v_partner and offer_id is not null
        group by offer_id
      ) t
    ), '{}'::jsonb)
  )
  into v_out;

  return v_out;
end;
$$;

revoke all on function public.affiliate_my_stats() from public, anon;
grant execute on function public.affiliate_my_stats() to authenticated;

comment on function public.affiliate_my_stats is
  'Click counts for the calling partner only. Returns aggregates, never click rows — a partner sees how their links perform, not who clicked them.';
