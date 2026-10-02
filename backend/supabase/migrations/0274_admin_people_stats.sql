-- 0274 — platform-wide numbers for the Admin → People cards.
--
-- The Business Owners, SIP & VKM and Avg Trust cards were computed from the 50
-- members on the page being shown (49 owners, 5 senior, trust 0) next to a Total
-- of 4,914, so they described the page, not the platform. This returns the real
-- figures in one call. Staff-only: checked inside, and execute is revoked from
-- anon (Supabase's default privileges hand it to anon/authenticated otherwise).

begin;

create or replace function public.admin_people_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.has_platform_permission('users.read') or public.has_platform_permission('admin.access')) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  return (
    select jsonb_build_object(
      'total',      count(*),
      'pending',    count(*) filter (where account_status = 'pending'),
      'restricted', count(*) filter (where account_status in ('suspended', 'deactivated', 'banned')),
      'senior',     count(*) filter (where uniklife_journey in ('sip', 'vkm')),
      'avg_trust',  coalesce(round(avg(trust_score))::int, 0),
      'owners',     (select count(distinct owner_id) from public.businesses where owner_id is not null)
    )
    from public.profiles
  );
end;
$$;

revoke all on function public.admin_people_stats() from public, anon, authenticated;
grant execute on function public.admin_people_stats() to authenticated;

commit;
