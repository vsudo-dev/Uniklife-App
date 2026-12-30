-- 0290: staff with learning.edit may write lesson_resources and course_resources on ANY course,
-- not only the course author. Same bug, same shape, as p_les_staff_write (0287) and
-- p_mod_staff_write (0289) — just never fixed for these two tables.
--
-- Why: p_lesson_res_write and p_course_res_write (0010) only let the course's author_id write
-- a row. A staff member who opens a course authored by someone else, adds a file or a web link
-- to an episode (or a course-wide resource), has the insert silently rejected by RLS — and the
-- admin UI never checked for that failure, so it always showed "Link added" / "Resource
-- uploaded" regardless. Reported live: a PDF link added to "Episode 4: Test" in "Marketing &
-- Sales Growth Bootcamp Batc 19 Recording" showed as added, but the resources table was empty.
--
-- NOT yet applied to the live database.

drop policy if exists p_lesson_res_staff_write on public.lesson_resources;
create policy p_lesson_res_staff_write on public.lesson_resources
  for all
  using ((select public.has_platform_permission('learning.edit')))
  with check ((select public.has_platform_permission('learning.edit')));

drop policy if exists p_course_res_staff_write on public.course_resources;
create policy p_course_res_staff_write on public.course_resources
  for all
  using ((select public.has_platform_permission('learning.edit')))
  with check ((select public.has_platform_permission('learning.edit')));
