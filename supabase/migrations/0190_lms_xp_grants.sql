-- ============================================================================
--  Uniklife — 0190_lms_xp_grants.sql
--
--  Locks the two functions 0189 introduced.
--
--  Postgres grants EXECUTE on a new function to PUBLIC by default, and on
--  Supabase that role chain reaches `anon`. So `grant execute … to authenticated`
--  does not restrict anything on its own — it adds a grant beside one that is
--  already there. Every SECURITY DEFINER function in this repo is expected to
--  revoke first; see the pattern in 0184 and 0185.
--
--  Neither function is exploitable as written: claim_learning_xp returns
--  `{awarded:false}` when auth.uid() is null, and a trigger function raises if
--  called directly. This closes the door anyway, because the next edit to either
--  body should not have to re-derive that argument.
-- ============================================================================

revoke all on function public.claim_learning_xp(text, uuid) from public, anon;
grant execute on function public.claim_learning_xp(text, uuid) to authenticated;

revoke all on function public.tg_recompute_learning_score_from_xp() from public, anon, authenticated;

-- recompute_learning_score predates 0189 and was only replaced, so it keeps the
-- ACL it already had — a CREATE OR REPLACE does not reset privileges. Stated
-- explicitly so nobody assumes it was missed.
