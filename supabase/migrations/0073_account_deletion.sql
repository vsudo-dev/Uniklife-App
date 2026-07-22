-- ============================================================================
--  0073_account_deletion.sql — in-app account deletion requests
--
--  Store compliance: Apple 5.1.1(v) requires account deletion to be
--  initiable inside the app; Google Play's Data Safety form requires a
--  public deletion URL (web /delete-account explains both paths).
--
--  request_account_deletion() records a pending request tied to the signed-in
--  user. Back office (service role / admin-ops) completes the purge within the
--  30-day window promised in the Privacy Policy.
-- ============================================================================

create table if not exists account_deletion_requests (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  email        text,
  reason       text,
  source       text not null default 'app'
               check (source in ('app', 'web', 'support')),
  status       text not null default 'pending'
               check (status in ('pending', 'processing', 'completed', 'cancelled')),
  requested_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists account_deletion_requests_status_idx
  on account_deletion_requests (status, requested_at);

alter table account_deletion_requests enable row level security;

-- Users may see their own requests (e.g. to show "deletion pending")
drop policy if exists p_del_req_own_read on account_deletion_requests;
create policy p_del_req_own_read on account_deletion_requests
  for select to authenticated
  using (user_id = auth.uid());

grant select on account_deletion_requests to authenticated;

-- Writes only through the RPC below (security definer) or service role.
create or replace function public.request_account_deletion(p_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  -- Idempotent: one open request per user
  select id into v_id
  from account_deletion_requests
  where user_id = auth.uid() and status in ('pending', 'processing')
  limit 1;
  if v_id is not null then
    return v_id;
  end if;

  insert into account_deletion_requests (user_id, email, reason, source)
  values (
    auth.uid(),
    (select email from auth.users where id = auth.uid()),
    nullif(trim(coalesce(p_reason, '')), ''),
    'app'
  )
  returning id into v_id;

  return v_id;
end;
$$;

-- Supabase default privileges also grant anon — revoke both explicitly.
-- (The auth.uid() guard already rejects anon; this is defense in depth.)
revoke all on function public.request_account_deletion(text) from public;
revoke all on function public.request_account_deletion(text) from anon;
grant execute on function public.request_account_deletion(text) to authenticated;
