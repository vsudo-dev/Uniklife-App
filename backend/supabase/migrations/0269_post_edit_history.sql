-- 0269 — Post edit history (Facebook / X style "View edit history").
--
-- posts.edited_at already exists (0001) and both clients stamp it on an edit.
-- What was missing is the record of what the post said BEFORE the edit, which
-- is what makes an "Edited" label trustworthy: anyone who can see the post can
-- open its history and read the earlier versions.
--
-- The history row is written by a BEFORE UPDATE trigger on posts, not by the
-- client, so it cannot be skipped: an edit from the web, the app, the admin
-- console or a script is recorded the same way.
--
-- What counts as an edit:
--   * the text changed, or
--   * the client bumped edited_at — which is how a media-only edit is signalled
--     (post_media is a separate table, so the post row itself would otherwise
--     not change). Clients write the posts row FIRST and replace post_media
--     after, so the snapshot of post_media taken here is the previous media.
-- Counter updates (like_count, comment_count, share_count), visibility changes
-- and moderation fields touch neither column, so they never create a version
-- and never set the "Edited" label.

create table if not exists public.post_edits (
  id             uuid primary key default gen_random_uuid(),
  post_id        uuid not null references public.posts(id) on delete cascade,
  editor_id      uuid references public.profiles(id) on delete set null,
  previous_text  text,
  previous_media jsonb not null default '[]'::jsonb,
  created_at     timestamptz not null default now()
);

create index if not exists post_edits_post_created_idx
  on public.post_edits (post_id, created_at desc);

alter table public.post_edits enable row level security;

-- Supabase default privileges hand ALL on every new public table to anon and
-- authenticated. Take that back, then grant only what the policies below use.
revoke all on public.post_edits from anon, authenticated, public;
grant select on public.post_edits to authenticated;

-- Read: exactly the people who can read the parent post. The EXISTS runs under
-- the caller's own RLS on posts (p_post_read), so visibility, audience levels,
-- moderation state and staff access are all inherited rather than restated.
drop policy if exists p_post_edits_read on public.post_edits;
create policy p_post_edits_read on public.post_edits
  for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_edits.post_id));

-- No INSERT policy and no INSERT grant: only the SECURITY DEFINER trigger
-- below writes history. Letting authors insert directly would let them forge
-- "earlier versions" their post never had, which defeats the point.
-- No UPDATE / DELETE policy either: history is append-only. Rows go away
-- only with the post (on delete cascade).

create or replace function public.tg_post_record_edit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.text is not distinct from old.text
     and new.edited_at is not distinct from old.edited_at then
    return new;
  end if;

  insert into public.post_edits (post_id, editor_id, previous_text, previous_media)
  values (
    old.id,
    coalesce(auth.uid(), old.author_id),
    old.text,
    coalesce(
      (select jsonb_agg(
                jsonb_build_object('kind', m.kind, 'url', m.url, 'label', m.label, 'position', m.position)
                order by m.position)
         from public.post_media m
        where m.post_id = old.id),
      '[]'::jsonb
    )
  );

  -- The server clock, not the client's, is the edit time.
  new.edited_at := now();
  return new;
end;
$$;

revoke all on function public.tg_post_record_edit() from public, anon, authenticated;

drop trigger if exists trg_post_record_edit on public.posts;
create trigger trg_post_record_edit
  before update of text, edited_at on public.posts
  for each row execute function public.tg_post_record_edit();
