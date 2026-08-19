-- ============================================================================
-- 0133 — user_flags: per-account "I've seen this, never again" bits.
--
-- The free-access banner's dismissal lived in localStorage, which made two
-- promises it couldn't keep: dismissing on one device did nothing for the
-- member's other devices, and the key was campaign-scoped so an extended end
-- date or a new giveaway resurrected a banner the member had already waved
-- away. The owner's instruction is the opposite contract: once dismissed,
-- always dismissed, everywhere.
--
-- A flag is presence-only — the row existing IS the answer, so there is no
-- value column to bikeshed and un-dismissing is a delete. Generic on purpose:
-- the next dismissible surface uses the same table with a different key
-- instead of growing its own storage.
-- ============================================================================

create table if not exists public.user_flags (
  user_id    uuid not null references auth.users(id) on delete cascade,
  flag       text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, flag)
);

alter table public.user_flags enable row level security;

-- Owner-only, both directions. Nobody else's client has any business reading
-- which banners a member has dismissed, and staff have no write path here —
-- a dismissal is the member's own act.
drop policy if exists p_user_flags_own on public.user_flags;
create policy p_user_flags_own on public.user_flags
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, delete on public.user_flags to authenticated;
