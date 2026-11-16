-- 0275 — "secure" lesson video provider.
--
-- A lesson can now be served as encrypted HLS from private R2 through the media
-- Worker (backend/media-worker), instead of a public URL that anyone can copy.
-- Such a lesson has video_provider = 'secure' and content_url = 'secure:<lesson id>'
-- (the marker keeps every existing "does this lesson have a video" check true).
-- Who may watch is decided per request by the lesson-stream edge function, which
-- calls the existing lesson_access_state() — enrolment, preview, drip and
-- sequential unlock all still apply.
--
-- The only schema change is allowing the new provider value. No data changes.

begin;

do $$
declare c text;
begin
  select conname into c
  from pg_constraint
  where conrelid = 'public.lessons'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%video_provider%';
  if c is not null then
    execute format('alter table public.lessons drop constraint %I', c);
  end if;
end $$;

alter table public.lessons
  add constraint lessons_video_provider_check
  check (video_provider is null
         or video_provider in ('youtube', 'vimeo', 'gdrive', 'mp4', 'url', 'upload', 'secure'));

commit;
