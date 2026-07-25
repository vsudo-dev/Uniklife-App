-- Referral attribution — make the invite → signup → activation chain actually record.
--
-- WHAT WAS BROKEN
--
-- Web has called attachReferralOnSignup() at signup since the referral program
-- shipped, and it inserts into referral_invites with referrer_id = the code
-- owner. But 0040's insert policy is `with check (referrer_id = auth.uid())`, and
-- at signup auth.uid() is the INVITEE. So every attribution insert was rejected
-- by RLS and swallowed by the caller's empty catch. Verified against production:
-- 13 profiles, 5 referral codes, 0 referral_invites, 0 referral_earnings.
--
-- Attribution is inherently a cross-user write (one user's action credits
-- another), which row-level ownership policies cannot express. Hence two
-- SECURITY DEFINER functions with the ownership rules written out explicitly,
-- rather than a policy loose enough to let clients do it directly.
--
-- Two privilege holes are closed at the same time, both confirmed by probing
-- production as a real non-staff user inside a rolled-back transaction:
--
--   * referral_invites UPDATE had USING but no WITH CHECK. Postgres then applies
--     USING as the check, and USING included `invitee_id = auth.uid()` — so an
--     invitee could update their own row to status='rewarded', reward_inr=999999.
--     Probe result: SUCCEEDED.
--   * referral_earnings INSERT was `with check (user_id = auth.uid())`, so any
--     authenticated user could write themselves an arbitrary 'approved' payout
--     row. Probe result: SUCCEEDED (₹500000, status approved).

/* ---------------------------- integrity ---------------------------- */

-- One attribution per invitee, enforced by the database rather than only by a
-- read-then-write check in the function: the client calls claim_referral on every
-- signup completion, and concurrent retries must not create two credited rows.
-- Pending email invites keep invitee_id null, so they are unaffected.
create unique index if not exists referral_invites_one_per_invitee
  on referral_invites (invitee_id)
  where invitee_id is not null;

/* ------------------------- signup attribution ------------------------- */

-- Called by the newly signed-up user with the code they arrived with.
-- Idempotent and safe to call on every signup, invite code or not.
create or replace function claim_referral(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid         uuid := auth.uid();
  norm        text := upper(btrim(coalesce(p_code, '')));
  ref_id      uuid;
  cfg         jsonb;
  enabled     boolean;
  signup_inr  numeric(12,2);
  gift        text;
  inv_id      uuid;
  cur_status  referral_invite_status;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'reason', 'not_authenticated');
  end if;
  if norm = '' then
    return jsonb_build_object('ok', false, 'reason', 'missing_code');
  end if;

  select user_id into ref_id from referral_codes where code = norm;
  if ref_id is null then
    return jsonb_build_object('ok', false, 'reason', 'unknown_code');
  end if;
  -- Someone sharing their own link with themselves must not pay out.
  if ref_id = uid then
    return jsonb_build_object('ok', false, 'reason', 'self_referral');
  end if;

  select id, status into inv_id, cur_status
    from referral_invites where invitee_id = uid limit 1;
  if inv_id is not null then
    return jsonb_build_object(
      'ok', true, 'reason', 'already_attributed',
      'invite_id', inv_id, 'status', cur_status
    );
  end if;

  select value into cfg from system_settings where key = 'referral_program';
  enabled    := coalesce((cfg->>'enabled')::boolean, true);
  signup_inr := coalesce((cfg->>'perSignupInr')::numeric, 0);
  gift       := nullif(coalesce(cfg->>'defaultGiftLabel', ''), '');

  -- Program off: still record who invited whom (the referrer's dashboard should
  -- show the signup) but credit nothing.
  if not enabled then
    signup_inr := 0;
  end if;

  -- Prefer completing a row the referrer already created for this code by email,
  -- so the same person doesn't appear twice on their dashboard.
  select id into inv_id
    from referral_invites
   where code = norm
     and referrer_id = ref_id
     and invitee_id is null
     and status = 'pending'
   order by created_at
   limit 1;

  begin
    if inv_id is not null then
      update referral_invites
         set invitee_id   = uid,
             status       = 'signed_up',
             signed_up_at = now(),
             reward_inr   = signup_inr,
             gift_label   = coalesce(gift_label, gift),
             updated_at   = now()
       where id = inv_id;
    else
      insert into referral_invites
        (referrer_id, code, invitee_id, status, signed_up_at, reward_inr, gift_label)
      values
        (ref_id, norm, uid, 'signed_up', now(), signup_inr, gift)
      returning id into inv_id;
    end if;
  exception when unique_violation then
    -- Lost a race with a concurrent claim; that one won and is equivalent.
    select id, status into inv_id, cur_status
      from referral_invites where invitee_id = uid limit 1;
    return jsonb_build_object(
      'ok', true, 'reason', 'already_attributed',
      'invite_id', inv_id, 'status', cur_status
    );
  end;

  -- 'pending' so a payout is still an explicit admin approval, matching how the
  -- admin referral screen already treats the ledger.
  if signup_inr > 0 then
    insert into referral_earnings
      (user_id, invite_id, kind, amount_inr, gift_label, description, status)
    values
      (ref_id, inv_id, 'signup', signup_inr, gift, 'Signup reward · ' || norm, 'pending');
  end if;

  return jsonb_build_object(
    'ok', true, 'reason', 'attributed', 'invite_id', inv_id,
    'referrer_id', ref_id, 'reward_inr', signup_inr
  );
end;
$$;

/* ------------------------ activation attribution ------------------------ */

-- Second half of the reward: the invitee did something real (activated a
-- business profile). Callable by the invitee for themselves; staff may pass any
-- user id. Idempotent — the status guard means a repeat call credits nothing.
create or replace function mark_referral_activated(p_uid uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller     uuid := auth.uid();
  target     uuid := coalesce(p_uid, auth.uid());
  cfg        jsonb;
  enabled    boolean;
  active_inr numeric(12,2);
  gift       text;
  inv        referral_invites;
begin
  if caller is null then
    return jsonb_build_object('ok', false, 'reason', 'not_authenticated');
  end if;
  if target <> caller and not is_platform_staff(caller) then
    return jsonb_build_object('ok', false, 'reason', 'forbidden');
  end if;

  select * into inv
    from referral_invites
   where invitee_id = target and status = 'signed_up'
   limit 1;
  if inv.id is null then
    -- No attribution, or already activated/rewarded. Not an error.
    return jsonb_build_object('ok', true, 'reason', 'no_change');
  end if;

  select value into cfg from system_settings where key = 'referral_program';
  enabled    := coalesce((cfg->>'enabled')::boolean, true);
  active_inr := coalesce((cfg->>'perActivatedInr')::numeric, 0);
  gift       := nullif(coalesce(cfg->>'defaultGiftLabel', ''), '');
  if not enabled then
    active_inr := 0;
  end if;

  update referral_invites
     set status       = 'activated',
         activated_at = now(),
         updated_at   = now()
   where id = inv.id;

  if active_inr > 0 then
    insert into referral_earnings
      (user_id, invite_id, kind, amount_inr, gift_label, description, status)
    values
      (inv.referrer_id, inv.id, 'activated', active_inr,
       coalesce(inv.gift_label, gift), 'Activation reward · ' || inv.code, 'pending');
  end if;

  return jsonb_build_object(
    'ok', true, 'reason', 'activated', 'invite_id', inv.id,
    'referrer_id', inv.referrer_id, 'reward_inr', active_inr
  );
end;
$$;

-- Both functions read auth.uid() and must never be reachable unauthenticated.
-- `revoke from public` alone is not enough here: Supabase's ALTER DEFAULT
-- PRIVILEGES puts an EXPLICIT execute grant for anon on every new function in
-- public, which a PUBLIC revoke leaves untouched — verified on this project
-- (has_function_privilege('anon', …, 'execute') stayed true). anon must be named.
revoke all on function claim_referral(text) from public, anon;
revoke all on function mark_referral_activated(uuid) from public, anon;
grant execute on function claim_referral(text) to authenticated;
grant execute on function mark_referral_activated(uuid) to authenticated;

/* ---------------------------- RLS hardening ---------------------------- */

-- Invitee-side transitions now happen only inside the definer functions above,
-- so no end user needs UPDATE on referral_invites. Staff keep full access
-- through p_referral_invites_staff, which is what the admin screen uses.
drop policy if exists p_referral_invites_update on referral_invites;

-- The payout ledger is written by the definer functions and by staff, never by
-- the client. p_referral_earnings_staff and p_referral_earnings_read remain.
drop policy if exists p_referral_earnings_insert on referral_earnings;

-- Payout amounts are money. Any signed-in user could rewrite perSignupInr.
drop policy if exists p_system_settings_referral_write on system_settings;
create policy p_system_settings_referral_write on system_settings
  for all
  using (key = 'referral_program' and is_platform_staff(auth.uid()))
  with check (key = 'referral_program' and is_platform_staff(auth.uid()));
