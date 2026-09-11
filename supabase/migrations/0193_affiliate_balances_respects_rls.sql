-- ============================================================================
--  0193 — affiliate_balances stops being readable by the whole internet
--
--  WHAT WAS WRONG
--
--  Two defaults met and produced a leak neither of them looks like on its own.
--
--    1. 0162 granted the view to `authenticated` and deliberately not to
--       `anon`. But this project's default privileges grant ALL on every new
--       relation in `public` to anon and authenticated — views included — so
--       anon held SELECT before that grant statement ever ran. Writing a
--       narrower grant does not remove a wider one.
--
--    2. A Postgres view runs with the privileges of its OWNER unless it says
--       otherwise. This one is owned by `postgres`, so it read
--       `affiliate_partners`, `affiliate_conversions` and `affiliate_payouts`
--       straight past their row-level security. Every policy on those three
--       tables is written `to authenticated ... user_id = auth.uid()`, and none
--       of it applied.
--
--  Verified against the live API with the publishable key, signed in as nobody:
--  GET /rest/v1/affiliate_balances returned 200 with partner_id, user_id and
--  every figure. One partner exists today and its numbers are zeros, so what
--  actually escaped is small — but it is the programme's earnings ledger, and
--  it would have grown quietly with the programme.
--
--  THE FIX, AND WHY IT IS TWO STATEMENTS
--
--  `security_invoker` makes the view read as the CALLER, so the policies on the
--  three tables underneath finally apply: a partner sees their own row, staff
--  see everyone's, anon sees nothing. Revoking anon's grant is belt and braces
--  against the same view being widened later.
--
--  Both are needed. security_invoker alone would leave anon holding SELECT on a
--  view that now returns nothing — harmless but untrue about intent. The revoke
--  alone would leave the RLS bypass in place for any future grant.
--
--  THE OTHER TWO PUBLIC VIEWS ARE DELIBERATE
--
--  `payment_gateways_public` and `ai_personas_public` are also owner-rights
--  views readable by anon, and both are meant to be: the first exposes the
--  gateway's PUBLISHABLE key (rzp_live_… is the one that ships in the browser)
--  and never the secret, the second is persona copy for the signed-out AI
--  screen. Checked column by column rather than assumed from the names.
-- ============================================================================

alter view public.affiliate_balances set (security_invoker = on);

revoke all on public.affiliate_balances from anon;

comment on view public.affiliate_balances is
  'Derived balances. available_inr is what a partner may actually request.
   security_invoker is ON: the view reads as the caller, so RLS on
   affiliate_partners / _conversions / _payouts decides the rows. Do not grant
   this to anon — it was reachable anonymously until 0193 because default
   privileges had already granted it.';
