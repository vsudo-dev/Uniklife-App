-- ============================================================================
--  0161 — SUPERSEDED BEFORE IT WAS EVER APPLIED. Deliberately does nothing.
--
--  This file used to create the affiliate schema. It was committed but never
--  run against any database, and it must not be run now, because three of its
--  decisions lose real money:
--
--   1. `record_affiliate_conversion` was granted to `anon`, took the sale
--      amount as a function argument, and credited the partner's balance from
--      it. Anyone on the internet could call it in a loop with a known
--      affiliate code, mint an unbounded balance, and withdraw it.
--   2. The partner UPDATE policy allowed `user_id = auth.uid()` across every
--      column, so a partner could write their own `pending_balance_inr`
--      directly. RLS cannot restrict columns; only column grants can.
--   3. Nothing was idempotent. The same `order_id` could be recorded any
--      number of times, crediting again on each retry.
--
--  It also seeded six invented campaigns — courses and cohorts that do not
--  exist on this platform, at prices nobody set — which would have appeared in
--  the partner portal as real things to earn on.
--
--  The replacement is `0162_affiliate_programme.sql` (schema) and
--  `0163_affiliate_functions.sql` (operations). Those create the same table
--  NAMES with a different and safer shape, which is the reason this file is
--  emptied rather than left in place: `create table if not exists` would
--  silently do nothing on a database that already has the new tables, and on a
--  fresh one it would win the race and leave the old, exploitable shape behind.
--  A migration that is dangerous only depending on the order it runs in is
--  worse than one that is simply gone.
--
--  Kept as a numbered file, rather than deleted, so the sequence has no hole
--  and so anyone reading the history finds this explanation instead of a gap.
-- ============================================================================

do $$
begin
  raise notice '0161 is intentionally a no-op; see 0162 and 0163.';
end $$;
