-- ===========================================================================
-- 0155 — No ratings, no reviews, anywhere
--
-- Nobody rates a business, an item, a course or a person. This is a community,
-- and a five-star average turns members into suppliers being scored.
--
-- Checked before writing: `reviews` was empty, and no business or course
-- carried a non-zero rating. So this removes structure, not anyone's words —
-- which is why it drops rather than archives.
--
-- WHAT GOES
--   reviews                     the table itself
--   trg_reviews_business_rating a trigger that rolled reviews into
--   trg_reviews_course_rollup   businesses.rating / courses.rating
--   trg_entitle_review          the plan meter on writing one
--   businesses.rating           the rolled-up averages themselves
--   businesses.review_count
--   courses.rating
--
-- The columns go too, not just the table. Leaving `rating numeric default 0`
-- behind would keep every card, sort and query able to read a score that can
-- now never change — a permanent 0.0 that reads as "rated badly" rather than
-- "not rated". Removing the column makes the absence explicit and breaks the
-- code that still reads it, which is the point: those call sites need to know.
-- ===========================================================================

-- Triggers first: dropping a table out from under a trigger that writes to
-- another table is how you get a half-dropped dependency chain.
drop trigger if exists trg_reviews_business_rating on public.reviews;
drop trigger if exists trg_reviews_course_rollup   on public.reviews;
drop trigger if exists trg_entitle_review          on public.reviews;

drop table if exists public.reviews cascade;

alter table public.businesses
  drop column if exists rating,
  drop column if exists review_count;

alter table public.courses
  drop column if exists rating;

-- The rollup functions have nothing left to roll up.
drop function if exists public.reviews_business_rating() cascade;
drop function if exists public.reviews_course_rollup() cascade;

comment on table public.businesses is
  'A business listing. No rating or review count since 0155 — members are not scored.';
