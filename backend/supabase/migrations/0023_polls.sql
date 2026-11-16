-- ============================================================================
--  0023_polls.sql — multi-select polls, change vote, vote_count triggers
-- ============================================================================

-- Single vs multi answer
alter table post_polls
  add column if not exists allow_multiple boolean not null default false;

-- Allow multiple option votes per user (toggle options independently).
-- Single-choice polls still use one row; app deletes previous before insert.
do $$
begin
  -- Drop legacy one-vote-per-user primary key if present
  if exists (
    select 1 from pg_constraint
    where conname = 'poll_votes_pkey'
      and conrelid = 'public.poll_votes'::regclass
  ) then
    alter table poll_votes drop constraint poll_votes_pkey;
  end if;
exception when others then
  null;
end $$;

-- New PK: one row per (post, user, option)
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'poll_votes_pkey'
      and conrelid = 'public.poll_votes'::regclass
  ) then
    alter table poll_votes
      add constraint poll_votes_pkey primary key (post_id, user_id, option_id);
  end if;
exception when others then
  -- if duplicate data blocks re-key, keep unique index fallback
  create unique index if not exists poll_votes_post_user_option_uidx
    on poll_votes (post_id, user_id, option_id);
end $$;

create index if not exists poll_votes_post_idx on poll_votes (post_id);
create index if not exists poll_options_post_idx on poll_options (post_id, position);

-- Keep vote_count accurate even when voters cannot UPDATE poll_options (RLS).
create or replace function sync_poll_option_vote_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    update poll_options
      set vote_count = vote_count + 1
    where id = NEW.option_id;
    return NEW;
  elsif TG_OP = 'DELETE' then
    update poll_options
      set vote_count = greatest(0, vote_count - 1)
    where id = OLD.option_id;
    return OLD;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_poll_vote_count on poll_votes;
create trigger trg_poll_vote_count
  after insert or delete on poll_votes
  for each row execute function sync_poll_option_vote_count();

-- Reconcile counts from existing vote rows (safe re-run)
update poll_options o
set vote_count = coalesce((
  select count(*)::int from poll_votes v where v.option_id = o.id
), 0);

-- RLS refresh: users vote on their own rows; everyone reads options/polls
drop policy if exists p_pollvote on poll_votes;
create policy p_pollvote_select on poll_votes for select
  using (user_id = auth.uid());
create policy p_pollvote_insert on poll_votes for insert
  with check (user_id = auth.uid());
create policy p_pollvote_delete on poll_votes for delete
  using (user_id = auth.uid());
-- no update needed (change vote = delete + insert)

grant select, insert, delete on poll_votes to authenticated;
grant select on post_polls to anon, authenticated;
grant select on poll_options to anon, authenticated;
