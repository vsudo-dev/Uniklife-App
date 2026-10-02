-- 0279 — every member has a membership row.
--
-- 0276 treated "no row" as "General, no batch, no expiry". That is correct for access,
-- but it makes filtering wrong: a join silently leaves out members who have no row, so
-- "General" and "No batch" counts and filters on the Users screen would be short. Giving
-- every member a row removes the special case without changing anything about access —
-- the defaults are exactly what "no row" meant.
--
-- • Backfill: one default row for each existing member (general, no batch, no end date).
-- • New members get theirs from a trigger on profiles. The trigger can NEVER block a
--   signup: any error inside it is swallowed with a warning (the earlier shared-trigger
--   incident, where one bad column name broke every account creation, is the reason).
--   It reads only new.id.

begin;

insert into public.member_memberships (user_id)
select p.id
  from public.profiles p
 where not exists (select 1 from public.member_memberships m where m.user_id = p.id)
on conflict (user_id) do nothing;

create or replace function public.tg_profile_membership_row()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    insert into public.member_memberships (user_id) values (new.id) on conflict (user_id) do nothing;
  exception when others then
    raise warning 'member_memberships row not created for %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

drop trigger if exists trg_profile_membership_row on public.profiles;
create trigger trg_profile_membership_row
  after insert on public.profiles
  for each row execute function public.tg_profile_membership_row();

-- The stats no longer need the implicit-General special case.
create or replace function public.admin_membership_stats()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not ((select public.has_platform_permission('users.read')) or (select public.has_platform_permission('admin.access'))) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'batches', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id,
               'members', coalesce(c.members, 0),
               'expired', coalesce(c.expired, 0),
               'expiring_30d', coalesce(c.expiring, 0))
             order by b.created_at)
        from public.member_batches b
        left join (
          select batch_id,
                 count(*) as members,
                 count(*) filter (where lms_valid_until < now()) as expired,
                 count(*) filter (where lms_valid_until >= now() and lms_valid_until < now() + interval '30 days') as expiring
            from public.member_memberships where batch_id is not null group by batch_id
        ) c on c.batch_id = b.id
    ), '[]'::jsonb),
    'tiers', coalesce((
      select jsonb_agg(jsonb_build_object('key', t.key, 'members', coalesce(c.members, 0)) order by t.rank)
        from public.membership_tiers t
        left join (select membership_tier, count(*) as members from public.member_memberships group by membership_tier) c
          on c.membership_tier = t.key
    ), '[]'::jsonb),
    'no_batch',     (select count(*) from public.member_memberships where batch_id is null),
    'expired',      (select count(*) from public.member_memberships where lms_valid_until < now()),
    'expiring_30d', (select count(*) from public.member_memberships where lms_valid_until >= now() and lms_valid_until < now() + interval '30 days'),
    'general_implicit', 0
  );
end;
$$;

revoke all on function public.admin_membership_stats() from public, anon;
grant execute on function public.admin_membership_stats() to authenticated;

commit;
