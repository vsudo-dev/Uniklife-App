-- ============================================================================
--  0256 — communities.member_count is kept live from community_members
--
--  Every "N members / subscribers" figure on web, mobile and admin reads
--  communities.member_count. Nothing maintained it: it was written by the demo
--  seed and by bulk imports, and no trigger touched it on join or leave. Live
--  on 2026-09-26 the column summed to 134 across communities while
--  community_members held 61 rows from 2 distinct people — Hyderabad showed 10
--  members and had 0. Admin → Community → "Total Subscribers" was that stale
--  sum.
--
--  1. Recount every community from community_members, once.
--  2. Keep it right: after any insert / delete (and a move between
--     communities) recount the affected community. A recount, not ±1, so a
--     missed event can never drift it again.
-- ============================================================================

begin;

update public.communities c
   set member_count = coalesce(m.n, 0)
  from (select c2.id, (select count(*) from public.community_members cm where cm.community_id = c2.id) as n
          from public.communities c2) m
 where m.id = c.id
   and c.member_count is distinct from coalesce(m.n, 0);

create or replace function public.tg_community_member_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    update public.communities
       set member_count = (select count(*) from public.community_members where community_id = new.community_id)
     where id = new.community_id;
  end if;
  if tg_op in ('DELETE', 'UPDATE') and (tg_op = 'DELETE' or old.community_id is distinct from new.community_id) then
    update public.communities
       set member_count = (select count(*) from public.community_members where community_id = old.community_id)
     where id = old.community_id;
  end if;
  return null;
end;
$$;

revoke all on function public.tg_community_member_count() from public, anon, authenticated;

drop trigger if exists trg_community_member_count on public.community_members;
create trigger trg_community_member_count
  after insert or delete or update of community_id on public.community_members
  for each row execute function public.tg_community_member_count();

commit;
