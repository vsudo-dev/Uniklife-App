-- ============================================================================
--  Uniklife V3 — 0010_lms_structure.sql
--  Full LMS: course status, richer lessons (multi video source), resources.
-- ============================================================================

-- Course lifecycle
alter table courses
  add column if not exists status text not null default 'draft'
    check (status in ('draft', 'published', 'archived')),
  add column if not exists category text,
  add column if not exists published_at timestamptz;

-- Lessons: multi-source video + content fields
alter table lessons
  add column if not exists description text,
  add column if not exists duration_label text,
  add column if not exists video_provider text
    check (video_provider is null or video_provider in (
      'youtube', 'vimeo', 'gdrive', 'mp4', 'url', 'upload'
    )),
  add column if not exists poster_url text,
  add column if not exists is_preview boolean not null default false,
  add column if not exists body_md text;

-- Module description (chapter summary)
alter table course_modules
  add column if not exists description text;

-- Lesson resources (downloads, attachments, links)
create table if not exists lesson_resources (
  id          uuid primary key default gen_random_uuid(),
  lesson_id   uuid not null references lessons(id) on delete cascade,
  title       text not null,
  kind        text not null default 'file'
    check (kind in ('file', 'link', 'download', 'slide')),
  url         text not null,
  file_name   text,
  mime_type   text,
  bytes       bigint,
  position    int not null default 0,
  created_at  timestamptz not null default now()
);

-- Course-level resources
create table if not exists course_resources (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references courses(id) on delete cascade,
  title       text not null,
  kind        text not null default 'file'
    check (kind in ('file', 'link', 'download')),
  url         text not null,
  file_name   text,
  mime_type   text,
  bytes       bigint,
  position    int not null default 0,
  created_at  timestamptz not null default now()
);

-- Learner uploads (assignment evidence / notebook files)
create table if not exists lesson_uploads (
  id          uuid primary key default gen_random_uuid(),
  lesson_id   uuid not null references lessons(id) on delete cascade,
  user_id     uuid not null references profiles(id) on delete cascade,
  title       text not null default 'Upload',
  url         text not null,
  file_name   text,
  mime_type   text,
  bytes       bigint,
  created_at  timestamptz not null default now()
);

create index if not exists idx_lesson_resources_lesson on lesson_resources(lesson_id);
create index if not exists idx_course_resources_course on course_resources(course_id);
create index if not exists idx_lesson_uploads_user on lesson_uploads(user_id, lesson_id);
create index if not exists idx_courses_status on courses(status) where status = 'published';

alter table lesson_resources enable row level security;
alter table course_resources enable row level security;
alter table lesson_uploads enable row level security;

-- Public can read resources for published courses
drop policy if exists p_lesson_res_read on lesson_resources;
create policy p_lesson_res_read on lesson_resources for select using (
  exists (
    select 1 from lessons l
    join course_modules m on m.id = l.module_id
    join courses c on c.id = m.course_id
    where l.id = lesson_id and (c.status = 'published' or c.author_id = auth.uid())
  )
);

drop policy if exists p_lesson_res_write on lesson_resources;
create policy p_lesson_res_write on lesson_resources for all using (
  exists (
    select 1 from lessons l
    join course_modules m on m.id = l.module_id
    join courses c on c.id = m.course_id
    where l.id = lesson_id and c.author_id = auth.uid()
  )
) with check (
  exists (
    select 1 from lessons l
    join course_modules m on m.id = l.module_id
    join courses c on c.id = m.course_id
    where l.id = lesson_id and c.author_id = auth.uid()
  )
);

drop policy if exists p_course_res_read on course_resources;
create policy p_course_res_read on course_resources for select using (
  exists (
    select 1 from courses c
    where c.id = course_id and (c.status = 'published' or c.author_id = auth.uid())
  )
);

drop policy if exists p_course_res_write on course_resources;
create policy p_course_res_write on course_resources for all using (
  exists (select 1 from courses c where c.id = course_id and c.author_id = auth.uid())
) with check (
  exists (select 1 from courses c where c.id = course_id and c.author_id = auth.uid())
);

drop policy if exists p_lesson_upload_own on lesson_uploads;
create policy p_lesson_upload_own on lesson_uploads for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Authors can read learner uploads for their courses
drop policy if exists p_lesson_upload_author on lesson_uploads;
create policy p_lesson_upload_author on lesson_uploads for select using (
  exists (
    select 1 from lessons l
    join course_modules m on m.id = l.module_id
    join courses c on c.id = m.course_id
    where l.id = lesson_id and c.author_id = auth.uid()
  )
);

-- Restrict public course listing to published (authors still see own via policy)
drop policy if exists p_course_read on courses;
create policy p_course_read on courses for select using (
  status = 'published' or author_id = auth.uid() or auth.uid() is not null
);

-- Authenticated can insert courses as author (admin create)
drop policy if exists p_course_write on courses;
create policy p_course_write on courses for all
  using (author_id = auth.uid() or auth.uid() is not null)
  with check (author_id = auth.uid() or auth.uid() is not null);

-- Ensure course-content bucket exists for LMS uploads
do $$ begin
  insert into storage.buckets (id, name, public)
  values ('course-content', 'course-content', true)
  on conflict (id) do nothing;
exception when others then
  raise notice 'course-content bucket: %', sqlerrm;
end $$;
