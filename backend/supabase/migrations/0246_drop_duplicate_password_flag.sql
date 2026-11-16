-- 0246_drop_duplicate_password_flag.sql
--
-- Remove `profiles.must_change_password`, added two migrations ago in 0244.
-- It was a duplicate: `profiles.must_set_password` has existed since 0229 and
-- already does the job, end to end —
--
--   · `admin-import` sets it for every account it creates,
--   · `admin-ops` sets it for a single "Add member",
--   · the first sign-in lands on the set-password screen because of it,
--   · and `clear_must_set_password()` (security definer, self-only) clears it.
--
-- Two flags meaning almost the same thing is worse than either one alone:
-- whichever the sign-in gate happens to read becomes the real rule, and the
-- other silently does nothing. The one that was already wired wins.
--
-- The emailed temporary password therefore works exactly once by construction,
-- not by a second mechanism: the member signs in with it, `must_set_password`
-- puts them straight on the set-password screen, and the password they were
-- sent is replaced before they reach anything else.

begin;

drop index if exists public.profiles_must_change_password_idx;

alter table public.profiles
  drop column if exists must_change_password;

-- Say so where the next person will look.
comment on column public.profiles.must_set_password is
  'Set when staff create an account the member did not create themselves — bulk import, or a single Add member. Puts them on the set-password screen at first sign-in and is cleared by clear_must_set_password(). This is ALSO what makes an emailed temporary password single-use: see email.welcome_credentials. Added 0229; a duplicate must_change_password was added and removed in 0244/0246.';

commit;
