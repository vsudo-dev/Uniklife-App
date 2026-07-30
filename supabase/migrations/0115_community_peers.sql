-- ============================================================================
--  0115_community_peers.sql
--  "You're both in 3 communities" — the reason to connect, computed.
--
--  Suggested people on the communities page were the same generic suggestions
--  shown everywhere else, with nothing tying them to the page. The useful
--  suggestion here is the one the page is about: members who sit in the same
--  communities you do, ranked by how many you share.
--
--  security INVOKER on purpose. community_members is readable under RLS
--  (p_cmem_read is `using (true)`), so this needs no elevated rights — it sees
--  exactly what the caller could already query, just aggregated in one round
--  trip instead of pulling every membership row to the browser and counting
--  there. Anyone already connected is dropped: this list exists to grow the
--  network, not to re-suggest it.
-- ============================================================================

create or replace function public.community_peers(p_limit integer default 6)
returns table (
  user_id            uuid,
  name               text,
  handle             text,
  avatar_url         text,
  role               text,
  company            text,
  city               text,
  verified           boolean,
  trust_score        integer,
  mutual_communities integer,
  shared_names       text[]
)
language sql
stable
security invoker
set search_path = public
as $$
  with mine as (
    select cm.community_id
      from public.community_members cm
     where cm.user_id = auth.uid()
  ),
  peers as (
    select t.user_id,
           count(*)::integer                        as mutual,
           (array_agg(c.name order by c.name))[1:3] as names
      from public.community_members t
      join mine on mine.community_id = t.community_id
      join public.communities c
        on c.id = t.community_id
       and c.deleted_at is null
     where t.user_id <> auth.uid()
     group by t.user_id
  )
  select p.id,
         p.name,
         p.handle,
         p.avatar_url,
         p.role,
         p.company,
         p.city,
         coalesce(p.verified, false),
         p.trust_score,
         peers.mutual,
         peers.names
    from peers
    join public.profiles p on p.id = peers.user_id
   where coalesce(p.account_status, 'active') = 'active'
     and not exists (
       select 1
         from public.connections cx
        where cx.state = 'connected'
          and (
            (cx.requester_id = auth.uid() and cx.addressee_id = p.id)
            or (cx.addressee_id = auth.uid() and cx.requester_id = p.id)
          )
     )
   order by peers.mutual desc, p.trust_score desc nulls last, p.name
   limit greatest(1, least(coalesce(p_limit, 6), 20));
$$;

comment on function public.community_peers(integer) is
  'Members who share communities with the caller, ranked by how many. Excludes existing connections.';

revoke all on function public.community_peers(integer) from public, anon;
grant execute on function public.community_peers(integer) to authenticated;
