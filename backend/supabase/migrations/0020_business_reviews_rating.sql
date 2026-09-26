-- ============================================================================
--  Platform business ratings (IndiaMART / Justdial style)
--  One review per user per business; rating + review_count stay in sync.
-- ============================================================================

-- One review per author per subject
create unique index if not exists reviews_author_subject_uidx
  on public.reviews (subject_type, subject_id, author_id);

create index if not exists reviews_subject_idx
  on public.reviews (subject_type, subject_id, created_at desc);

-- Recompute businesses.rating + review_count from platform reviews
create or replace function public.refresh_business_rating_from_reviews()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  sid uuid;
  stype text;
  avg_r numeric(3,2);
  cnt int;
begin
  if tg_op = 'DELETE' then
    sid := old.subject_id;
    stype := old.subject_type;
  else
    sid := new.subject_id;
    stype := new.subject_type;
  end if;

  if stype is distinct from 'business' then
    return coalesce(new, old);
  end if;

  select
    coalesce(round(avg(rating)::numeric, 1), 0),
    count(*)::int
  into avg_r, cnt
  from public.reviews
  where subject_type = 'business'
    and subject_id = sid;

  update public.businesses
  set
    rating = avg_r,
    review_count = cnt,
    updated_at = now()
  where id = sid;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_reviews_business_rating on public.reviews;
create trigger trg_reviews_business_rating
  after insert or update or delete on public.reviews
  for each row
  execute function public.refresh_business_rating_from_reviews();

-- Backfill existing business ratings from reviews (if any)
update public.businesses b
set
  rating = coalesce(x.avg_r, 0),
  review_count = coalesce(x.cnt, 0),
  updated_at = now()
from (
  select
    subject_id,
    round(avg(rating)::numeric, 1) as avg_r,
    count(*)::int as cnt
  from public.reviews
  where subject_type = 'business'
  group by subject_id
) x
where b.id = x.subject_id;

-- Ensure public can read reviews; authors manage their own
drop policy if exists p_review_read on public.reviews;
create policy p_review_read on public.reviews
  for select using (true);

drop policy if exists p_review_insert on public.reviews;
create policy p_review_insert on public.reviews
  for insert to authenticated
  with check (author_id = auth.uid() and subject_type in ('business', 'product', 'course'));

drop policy if exists p_review_update on public.reviews;
create policy p_review_update on public.reviews
  for update to authenticated
  using (author_id = auth.uid())
  with check (author_id = auth.uid());

drop policy if exists p_review_delete on public.reviews;
create policy p_review_delete on public.reviews
  for delete to authenticated
  using (author_id = auth.uid());

-- Realtime for live review feeds
do $$
begin
  execute 'alter publication supabase_realtime add table public.reviews';
exception
  when duplicate_object then null;
  when others then raise notice 'reviews realtime: %', sqlerrm;
end $$;
