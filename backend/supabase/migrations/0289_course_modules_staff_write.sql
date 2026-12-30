-- 0289: staff with learning.edit may write chapters (course_modules) of ANY course, not only the course author.
--
-- Why: p_mod_write (0002) only lets the course's author_id write a course_modules row. A staff member who
-- opens a course authored by someone else (e.g. "Ultimate Business Mastery 3 Days Offline Recordong") and
-- clicks "Add chapter" gets "Could not add chapter" — the insert is rejected by RLS before it reaches the
-- table, because course_modules never received the equivalent of 0287's lessons fix. Read access already
-- allows learning.view staff (p_mod_read); this gives the matching write path, identical in shape to
-- p_les_staff_write (0287).
--
-- NOT yet applied to the live database.

drop policy if exists p_mod_staff_write on public.course_modules;
create policy p_mod_staff_write on public.course_modules
  for all
  using ((select public.has_platform_permission('learning.edit')))
  with check ((select public.has_platform_permission('learning.edit')));
