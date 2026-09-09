-- ============================================================================
--  Uniklife — 0069_lms_p1.sql
--  LMS restructure, Phase 1: Tutor-LMS-style course metadata + course reviews.
--
--  Additive only. Wishlist reuses `saved_entities` (entity_type='course') and
--  certificates reuse the existing `certificates` table — no schema change for
--  those. This migration adds the course "marketing" metadata (what you'll
--  learn / requirements / audience / instructor bio) and wires the polymorphic
--  `reviews` table for courses: one review per learner, with a live rollup into
--  courses.rating + courses.review_count so cards/pages show real ratings.
-- ============================================================================

/* ---- course metadata -------------------------------------------------------
   Tutor's "What you'll learn", "Requirements", "Target audience" bullet lists,
   plus a richer instructor identity than the existing free-text mentor_name. */
alter table public.courses
  add column if not exists learn_points          text[] not null default '{}',
  add column if not exists requirements           text[] not null default '{}',
  add column if not exists target_audience        text[] not null default '{}',
  add column if not exists instructor_title       text,
  add column if not exists instructor_bio         text,
  add column if not exists instructor_avatar_url  text,
  add column if not exists review_count           int    not null default 0;

/* ---- course reviews (one per learner) + fast lookup ------------------------
   Partial unique index scopes the constraint to course reviews only, so it
   never affects business/product reviews on the same polymorphic table. It
   also lets the client upsert (on_conflict) a learner's single course review. */
create unique index if not exists reviews_course_author_uidx
  on public.reviews (subject_id, author_id)
  where subject_type = 'course';

create index if not exists reviews_course_subject_idx
  on public.reviews (subject_id)
  where subject_type = 'course';

/* Keep courses.rating (avg, 1 dp) + review_count in sync with course reviews. */
create or replace function public.recompute_course_rating(p_course uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.courses c set
    rating = coalesce((
      select round(avg(r.rating)::numeric, 1)
      from public.reviews r
      where r.subject_type = 'course' and r.subject_id = p_course
    ), 0),
    review_count = (
      select count(*)
      from public.reviews r
      where r.subject_type = 'course' and r.subject_id = p_course
    )
  where c.id = p_course;
$$;

create or replace function public.trg_course_review_rollup()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.subject_type = 'course' then
      perform public.recompute_course_rating(old.subject_id);
    end if;
    return old;
  end if;

  if new.subject_type = 'course' then
    perform public.recompute_course_rating(new.subject_id);
  end if;
  -- If a review was re-pointed to a different course, refresh the old one too.
  if tg_op = 'UPDATE' and old.subject_type = 'course'
     and old.subject_id is distinct from new.subject_id then
    perform public.recompute_course_rating(old.subject_id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_reviews_course_rollup on public.reviews;
create trigger trg_reviews_course_rollup
  after insert or update or delete on public.reviews
  for each row execute function public.trg_course_review_rollup();

/* Backfill rollups for any course reviews that already exist. */
update public.courses c set
  rating = coalesce(
    (select round(avg(r.rating)::numeric, 1)
       from public.reviews r
      where r.subject_type = 'course' and r.subject_id = c.id),
    rating),
  review_count = (
    select count(*)
      from public.reviews r
     where r.subject_type = 'course' and r.subject_id = c.id);
