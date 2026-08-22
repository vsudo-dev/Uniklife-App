-- ===========================================================================
-- 0147 — Posts can point at what they announce
--
-- `posts` has carried exactly one link since 0001: rfq_id. That is why a
-- requirement posted to the feed renders a proper card with quantity, budget
-- and city, while a product or an event posted the same way arrives as a bare
-- line of text.
--
-- The create screens already write a post for each — they just have nowhere to
-- record WHAT was created, so the feed cannot show it. post_kind has no
-- 'product'/'event'/'community' member either (it is update, question,
-- requirement, achievement, poll), so those all land as 'update' and become
-- indistinguishable from someone's status.
--
-- Widening the enum was the other option and is worse: post_kind is read in
-- filters, badges and analytics across both clients, and every one of those
-- would need to learn three new members to keep working. A nullable link says
-- the same thing without changing what a post IS — exactly how rfq_id already
-- behaves.
--
-- on delete set null, matching rfq_id: deleting a product should not delete the
-- announcement that it existed, it should leave a post that no longer links.
-- ===========================================================================

alter table public.posts
  add column if not exists product_id uuid
    references public.products(id) on delete set null,
  add column if not exists event_id uuid
    references public.events(id) on delete set null,
  add column if not exists community_id uuid
    references public.communities(id) on delete set null;

comment on column public.posts.product_id is
  'The catalogue product this post announces. Null for every other kind. Mirrors rfq_id.';
comment on column public.posts.event_id is
  'The event this post announces. Null for every other kind.';
comment on column public.posts.community_id is
  'The community this post announces. Null for every other kind.';

-- The feed hydrates attachments by collecting ids from a page of posts and
-- fetching them in one batch, so these are looked up by the id column.
create index if not exists posts_product_id_idx
  on public.posts (product_id) where product_id is not null;
create index if not exists posts_event_id_idx
  on public.posts (event_id) where event_id is not null;
create index if not exists posts_community_id_idx
  on public.posts (community_id) where community_id is not null;
