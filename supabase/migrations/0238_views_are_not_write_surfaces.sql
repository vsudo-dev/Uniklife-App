-- ============================================================================
--  0238 — anon could write to payment_gateways through a "public" view
--
--  Found during the production-readiness pass (2026-09-22) by re-running
--  `supabase db advisors --type security` and then, unlike the 2026-09-18
--  pass, checking the WRITE side of the three `security_definer_view`
--  findings rather than only auditing which columns they expose.
--
--  THE BUG
--
--  This project's default privileges grant `arwd` (SELECT/INSERT/UPDATE/
--  DELETE) on every new relation in `public` to anon and authenticated --
--  the trap 0193 and 0216 already documented for tables. On a TABLE that is
--  harmless, because RLS is what actually decides. On a VIEW it is not:
--
--    · the view is owned by `postgres`, which owns the underlying tables too,
--    · none of those tables set `force row level security`,
--    · so a view without `security_invoker` executes as the table owner and
--      RLS is skipped entirely, and
--    · a single-table view with no aggregate/join is AUTO-UPDATABLE, so the
--      inherited INSERT/UPDATE/DELETE grants are not decorative.
--
--  Two views hit all four conditions:
--
--    · public.payment_gateways_public  -> payment_gateways
--    · public.ai_personas_public       -> ai_personas
--
--  Proven live, in a rolled-back transaction, as the `anon` role -- i.e. an
--  unauthenticated request carrying nothing but the publishable key:
--
--    begin; set local role anon;
--    update public.payment_gateways_public set name = name || '_pentest'
--      returning id, name;   -- returned: Razorpay_pentest
--    rollback;
--
--  So anyone on the internet could rename, disable, or flip `is_default` on
--  the live payment gateways, and rewrite the `public_key`/`merchant_id` the
--  checkout screen reads. No money moves through these columns directly, but
--  pointing checkout at an attacker's public key or disabling every gateway
--  is a payments outage / redirection primitive. Treated as critical.
--
--  The 2026-09-18 pass looked at these two views and recorded them as "safe,
--  no secrets in the columns". That read was correct and is unchanged; the
--  gap was that nobody asked whether the view could be written THROUGH.
--
--  THE FIX
--
--  Revoke every write privilege on every view in `public` from anon and
--  authenticated. SELECT is deliberately left exactly as it is on each view,
--  so no read path changes and nothing in the app or the mobile client can
--  break -- this migration removes only privileges that no client has ever
--  used.
--
--  WHAT IS *NOT* A BUG HERE, so a future pass does not "fix" it
--
--  `lesson_cards` also shows up as a `security_definer_view` that anon can
--  read past RLS (anon sees 34 rows through it, 0 from `lessons` directly).
--  That is 0236's deliberate design and must stay: the catalogue has to show
--  lesson titles to a signed-out visitor, which is safe precisely because the
--  view carries no `content_url`, `body_md` or `meta` column. Turning on
--  `security_invoker` there would blank the curriculum for every locked
--  lesson. It is listed below only to have its write grants removed, like
--  every other view.
--
--  FOR ANY FUTURE VIEW
--
--  `create view` in this database silently hands anon full CRUD. Every new
--  view needs the `revoke` below, and should set `security_invoker = on`
--  unless it exists specifically to read past RLS (and then only if it
--  exposes no sensitive column).
-- ============================================================================

begin;

do $$
declare
  v record;
begin
  for v in
    select c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('v', 'm')
  loop
    execute format(
      'revoke insert, update, delete, truncate, references, trigger on public.%I from anon, authenticated',
      v.relname
    );
  end loop;
end
$$;

commit;
