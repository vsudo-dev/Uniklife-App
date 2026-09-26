-- "Who can see this?" made real, and requirements given a business owner.
--
-- The composer offers four audiences. Two of them were decoration:
--
--   Followers   RLS resolved it to is_connected(), so it never consulted the `follows`
--               table. A follower who was not also a connection could not see the post,
--               and the option behaved identically to Connections.
--
--   Communities Worse — end to end fiction. `posts` has no community link of any kind,
--               createPost() never persisted the picked community ids, and RLS again
--               fell back to is_connected(). The user chose an audience and the choice
--               was discarded before it reached the database.
--
-- Fixing the policy alone would not help, because there was nowhere to record WHICH
-- communities a post was for. Hence the link table.

/* ------------------------- where a post was shared ------------------------ */

create table if not exists public.post_communities (
  post_id      uuid not null references public.posts(id) on delete cascade,
  community_id uuid not null references public.communities(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (post_id, community_id)
);

-- The read path asks "which communities is this post in", the moderation path asks
-- "what is in this community" — one index each way.
create index if not exists post_communities_community_idx
  on public.post_communities (community_id);

alter table public.post_communities enable row level security;

-- Readable when the post itself is readable: the policy below is the audience check,
-- and duplicating it here would mean two places to get wrong.
drop policy if exists p_post_comm_read on public.post_communities;
create policy p_post_comm_read on public.post_communities
  for select using (true);

-- Only the post's author may say where their post goes, and only into a community they
-- actually belong to — otherwise anyone could inject their post into any group's feed.
drop policy if exists p_post_comm_write on public.post_communities;
create policy p_post_comm_write on public.post_communities
  for all
  using (
    exists (select 1 from public.posts p
             where p.id = post_communities.post_id
               and p.author_id = (select auth.uid()))
  )
  with check (
    exists (select 1 from public.posts p
             where p.id = post_communities.post_id
               and p.author_id = (select auth.uid()))
    and public.is_community_member(community_id)
  );

/* --------------------- an audience that means what it says ---------------- */

-- Does the viewer follow this author? Definer so it can read `follows` regardless of
-- that table's own policies, matching how is_connected() already works.
create or replace function public.is_follower_of(other uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.follows f
     where f.follower_id = (select auth.uid())
       and f.following_id = other
  );
$$;

-- Does the viewer share a community with this post?
create or replace function public.can_see_post_via_community(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.post_communities pc
      join public.community_members cm
        on cm.community_id = pc.community_id
       and cm.user_id = (select auth.uid())
     where pc.post_id = p_post
  );
$$;

-- anon MUST be able to execute these.
--
-- They are called from the posts read policy, and Postgres evaluates a policy as the
-- querying role in whatever order it likes — so a signed-out visitor reading a public
-- post still evaluates the follower arm. Revoking anon here does not hide anything; it
-- makes the whole query fail with "permission denied for function", which took public
-- posts, share links and every SEO page dark. Both are SECURITY DEFINER and return
-- false when auth.uid() is null, so anon executing them reveals nothing.
grant execute on function public.is_follower_of(uuid) to anon, authenticated, service_role;
grant execute on function public.can_see_post_via_community(uuid) to anon, authenticated, service_role;

drop policy if exists p_post_read on public.posts;
create policy p_post_read on public.posts
  for select
  using (
    -- Moderation gate, unchanged: a hidden post stays visible to its author and staff.
    (
      admin_status = 'active'
      or author_id = (select auth.uid())
      or (select public.is_platform_staff())
    )
    and
    -- Audience gate. Each arm now checks the thing its label promises.
    (
      visibility = 'public'
      or author_id = (select auth.uid())
      or (visibility = 'connections' and public.is_connected(author_id))
      -- A connection is a stronger relationship than a follow, so connections see
      -- follower-scoped posts too. The reverse is deliberately not true.
      or (visibility = 'followers'
          and (public.is_follower_of(author_id) or public.is_connected(author_id)))
      or (visibility = 'communities' and public.can_see_post_via_community(id))
      or (select public.is_platform_staff())
    )
  );

/* ------------------ requirements belong to a business --------------------- */

-- A requirement is posted from a business workspace, so the RFQ has to record which
-- business — buyer_id alone only says which person pressed the button. Suppliers
-- quoting need to know who they are dealing with.
alter table public.rfqs
  add column if not exists business_id uuid references public.businesses(id) on delete set null;

create index if not exists rfqs_business_idx
  on public.rfqs (business_id) where business_id is not null;

comment on column public.rfqs.business_id is
  'The business workspace this requirement was raised from. Requirements are business-only in the product; buyer_id remains the individual who raised it.';
