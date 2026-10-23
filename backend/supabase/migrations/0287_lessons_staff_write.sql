-- 0287: staff with learning.edit may write lessons of ANY course, not only the course author.
--
-- Why: p_les_write (0002) only lets the course's author_id write a lesson. An owner / super admin who opens
-- someone else's course (e.g. "Test Upload", authored by another admin) could press Save Episode and get the
-- toast "Lesson saved" while Postgres silently updated 0 rows (RLS filters the row out; no error is raised).
-- That is why a video picked from Google Drive "did not save" on such a lesson. Read access already allows
-- learning.view staff (p_les_read); this gives the matching write path.
--
-- NOT yet applied to the live database.

drop policy if exists p_les_staff_write on public.lessons;
create policy p_les_staff_write on public.lessons
  for all
  using ((select public.has_platform_permission('learning.edit')))
  with check ((select public.has_platform_permission('learning.edit')));
