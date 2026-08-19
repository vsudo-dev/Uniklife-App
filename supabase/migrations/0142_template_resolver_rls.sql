-- ============================================================================
--  0142_template_resolver_rls.sql
--
--  comm_template_for_event() bypassed the staff-only RLS on comm_templates.
--
--  Migration 0050 deliberately locked that table to platform staff — read
--  access exposes the exact body of every transactional message, and write
--  access would let anyone inject content into an OTP email. 0139 then added a
--  SECURITY DEFINER resolver over the same table, which runs as the owner and
--  so ignores the policy entirely.
--
--  Worse, it was reachable anonymously. The intent was to expose it only to the
--  edge function, and 0139 wrote:
--
--      revoke all on function ... from public;
--      grant execute on function ... to service_role, authenticated;
--
--  But `public` there is the PUBLIC pseudo-role, and Supabase's ALTER DEFAULT
--  PRIVILEGES had already granted EXECUTE on new public-schema functions to
--  `anon` and `authenticated` as named roles. Revoking PUBLIC removed a grant
--  that was not the one doing the work, so `anon` kept its own. Verified against
--  production before this fix: an unauthenticated POST to
--  /rest/v1/rpc/comm_template_for_event with only the publishable key returned
--  the full auth.otp.email row, subject and body_html included.
--
--  Two changes, either of which would close it, both applied:
--    1. SECURITY INVOKER — RLS now applies to whoever calls it, so the function
--       can never be a way around the table's own policy.
--    2. EXECUTE granted to service_role alone. The only caller is comm-gateway
--       using the service role; the studio reads comm_templates directly and is
--       already allowed to by the staff policy.
-- ============================================================================

create or replace function public.comm_template_for_event(
  p_event   text,
  p_locale  text default 'en',
  p_channel text default 'email'
)
returns setof public.comm_templates
language sql
stable
security invoker
set search_path = public
as $$
  select *
    from public.comm_templates
   where event_key = p_event
     and channel   = p_channel
     and status    = 'active'
   order by
     (locale = p_locale) desc,
     (locale = 'en')     desc,
     is_default          desc,
     updated_at          desc
   limit 1;
$$;

-- Strip the PUBLIC grant *and* the named-role grants that default privileges
-- installed. Revoking from PUBLIC alone is what left this open.
revoke all on function public.comm_template_for_event(text, text, text) from public;
revoke all on function public.comm_template_for_event(text, text, text) from anon;
revoke all on function public.comm_template_for_event(text, text, text) from authenticated;

grant execute on function public.comm_template_for_event(text, text, text) to service_role;
