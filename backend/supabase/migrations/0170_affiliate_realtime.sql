-- ============================================================================
--  0170 — Put the affiliate tables on the wire
--
--  The portal subscribes to its own conversions, payouts and enrolments so a
--  partner sees a sale land, a credit clear or a payout settle without
--  reloading. None of that would have worked: a `postgres_changes`
--  subscription against a table that is not in the `supabase_realtime`
--  publication succeeds, stays open, and never delivers anything.
--
--  That is the worst shape of bug for this feature — it looks live, and it is
--  only wrong when something happens, which is the moment the partner is
--  watching most closely.
--
--  REPLICA IDENTITY FULL, deliberately
--
--  The subscriptions are filtered on `partner_id`, which is not the primary
--  key. With the default replica identity the old row is not written to WAL, so
--  an UPDATE or DELETE arrives without the column the filter needs and is
--  dropped — meaning a partner would see inserts but never see a credit change
--  from pending to approved, which is the single most important update on the
--  screen. FULL costs extra WAL per write; on tables that see a handful of rows
--  a day that is not a trade worth optimising.
--
--  RLS still applies. Supabase evaluates the subscriber's policies before
--  delivering a change, so a partner receives only rows they could already
--  have read — the same slice, arriving sooner.
-- ============================================================================

alter table public.affiliate_conversions replica identity full;
alter table public.affiliate_payouts     replica identity full;
alter table public.affiliate_enrollments replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'affiliate_conversions'
  ) then
    alter publication supabase_realtime add table public.affiliate_conversions;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'affiliate_payouts'
  ) then
    alter publication supabase_realtime add table public.affiliate_payouts;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'affiliate_enrollments'
  ) then
    alter publication supabase_realtime add table public.affiliate_enrollments;
  end if;
end $$;
