/* ============================================================================
   Close the five Supabase Advisor security findings.

   Two distinct bugs, both of which let an ANONYMOUS caller read data that RLS
   was supposed to protect. Both were verified against production before and
   after this migration, inside a transaction that was rolled back.

   ---------------------------------------------------------------------------
   1. RLS was enabled on a PARTITIONED TABLE but not on its partitions
   ---------------------------------------------------------------------------

   public.analytics_events is partitioned by day and has RLS with sensible
   policies: authenticated may insert, and may select only its own rows. But its
   two partitions — analytics_events_default and analytics_events_2026_07_24,
   created directly in 0003 — had RLS switched OFF, zero policies, and the full
   default grant of SELECT/INSERT/UPDATE/DELETE/TRUNCATE to anon and
   authenticated.

   In Postgres, a partition reached DIRECTLY is governed by its own RLS, not the
   parent's. PostgREST exposes every table in the `public` schema, so
   GET /rest/v1/analytics_events_default returned every user's analytics rows to
   an unauthenticated caller, and DELETE removed them. Measured on production:
   anon read all seeded rows and a subsequent anon DELETE succeeded.

   The fix enables RLS on each partition and revokes the direct grants. No
   policies are added to the partitions on purpose — RLS with no policy denies
   everything, so the ONLY route to this data is through the parent, where the
   real policies live and are already correct. Verified afterwards: anon and
   authenticated are both denied a direct read, while the owning user still reads
   exactly its own row through the parent and inserts through the parent still
   succeed, so event tracking is unaffected.

   The loop covers whatever partitions exist rather than naming the two, so this
   also catches any partition added between writing and running it. The comment
   in 0003 about a scheduler pre-creating tomorrow's partition is aspirational —
   no such job exists — but if one is ever added it MUST enable RLS on each new
   partition, or this hole reopens silently.

   ---------------------------------------------------------------------------
   2. Views ran as their owner, bypassing the RLS of the tables beneath them
   ---------------------------------------------------------------------------

   A view without `security_invoker` executes with the privileges of its owner.
   These are owned by `postgres`, which has BYPASSRLS, so every underlying policy
   was skipped and the view returned all rows to anyone holding SELECT on it.

   - ai_usage_by_user       anon and authenticated could SELECT. It aggregates
                            ai_usage_events per user, so an anonymous caller
                            could enumerate every user's AI request counts and
                            spend. Measured on production: anon read 8 rows.
   - platform_role_summary  anon and authenticated could SELECT, exposing the
                            platform's entire role structure — names, ranks,
                            default dashboards, permission counts. Measured:
                            anon read 30 rows.
   - admin_activity_events  service_role only, so not reachable from a client,
                            but flagged and fixed for the same reason.

   security_invoker is the right fix rather than revoking access, because the
   underlying tables ALREADY carry the correct policies: ai_usage_events allows
   `user_id = auth.uid() OR is_platform_staff()`, and platform_roles allows
   `is_platform_staff()`. Switching to invoker semantics simply lets those
   policies do their job. Verified afterwards: anon is denied both views; an
   ordinary signed-in user sees exactly its own usage row and zero roles; and a
   staff user — which is how the admin console connects, as `authenticated`
   rather than service_role — still sees all users and all roles, so
   /admin keeps working. admin_activity_events still returns rows to
   service_role, because BYPASSRLS applies to the invoker inside the SECURITY
   DEFINER admin RPCs that read it.

   ---------------------------------------------------------------------------
   Deliberately NOT changed: payment_gateways_public
   ---------------------------------------------------------------------------

   The Advisor flags this view too, and it stays as it is. It exists precisely so
   an unauthenticated checkout can read the non-secret fields of enabled
   gateways: id, vendor, name, enabled, is_default, mode, public_key,
   merchant_id, sort_order. The table behind it also holds secret_key,
   webhook_secret and config, and its only policy is staff-only.

   Adding security_invoker would make anon evaluate that staff policy and see no
   gateways at all, breaking payments. Granting anon a policy on the table
   instead would be far worse: anon already holds a table-level SELECT grant on
   payment_gateways, and RLS is the only thing standing between it and the secret
   keys — a permissive policy would hand them over. Definer semantics on a view
   that projects only safe columns is the correct design here, so this finding is
   accepted rather than "fixed".
   ============================================================================ */

/* ---- 1. RLS on every partition of analytics_events ----------------------- */

do $$
declare
  r record;
begin
  for r in
    select i.inhrelid::regclass as part
      from pg_inherits i
     where i.inhparent = 'public.analytics_events'::regclass
  loop
    execute format('alter table %s enable row level security', r.part);
    -- No policies here by design: deny-all on the partition forces all access
    -- through the parent, which is where the real policies are.
    execute format('revoke all on %s from anon, authenticated', r.part);
    raise notice 'secured partition %', r.part;
  end loop;
end $$;

/* ---- 2. Views respect the caller's RLS ---------------------------------- */

alter view public.ai_usage_by_user      set (security_invoker = on);
alter view public.platform_role_summary set (security_invoker = on);
alter view public.admin_activity_events set (security_invoker = on);

/* Defence in depth: with invoker semantics anon already gets nothing, but it has
   no business reaching either of these at all. Staff read them as
   `authenticated`, so that grant stays. */
revoke select on public.ai_usage_by_user      from anon;
revoke select on public.platform_role_summary from anon;
