-- ============================================================================
--  0171 — Publish the partner row too
--
--  0170 put conversions, payouts and enrolments on the wire and missed the one
--  table whose change the partner is most likely to be sitting and waiting for:
--  their own approval.
--
--  Someone who has just submitted an application is looking at a screen that
--  says "under review". That is the single moment in this programme where a
--  person is most likely to be staring at the page, and it was the one change
--  that would not arrive without a reload.
--
--  RLS keeps this to their own row — the partner select policy is
--  `user_id = auth.uid() or is_platform_staff()` — so publishing the table
--  broadcasts a partner's approval only to that partner.
-- ============================================================================

alter table public.affiliate_partners replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'affiliate_partners'
  ) then
    alter publication supabase_realtime add table public.affiliate_partners;
  end if;
end $$;
