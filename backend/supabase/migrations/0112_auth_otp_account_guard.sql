-- ============================================================================
--  0112_auth_otp_account_guard.sql
--  Stops "Forgot password" from being a back door into the product.
--
--  The auth-otp edge function used to create an account for any address that
--  could receive a code. Someone who had never registered could open Forgot
--  password, type any mailbox they controlled, read the code, and land inside
--  the app on a freshly minted account — no signup, no onboarding, no terms.
--  Recovery and passwordless sign-in must now resolve to an account that
--  already exists; only the signup flow may bring one into being.
--
--  Two pieces live here:
--    1. `reset` joins the purposes a challenge may carry, so recovery codes are
--       distinguishable from sign-in and signup codes and cannot be swapped
--       between flows.
--    2. `auth_identity_user_id` answers "does this email/phone already belong
--       to an account?" for the edge function. It replaces a paged admin list
--       call that only ever read the first 200 users — with more members than
--       that, an existing member looked new and got a second, empty account.
-- ============================================================================

alter table public.auth_otp_challenges
  drop constraint if exists auth_otp_challenges_purpose_check;

alter table public.auth_otp_challenges
  add constraint auth_otp_challenges_purpose_check
  check (purpose in ('login', 'signup', 'link', 'verify', 'reset'));

/**
 * The account id behind an email or phone, or null when nobody owns it.
 *
 * Security definer because auth.users is not readable by any API role. The
 * grant is service_role only: this is an existence oracle, and anon must not
 * be able to ask it whether an address is registered. The edge function calls
 * it with the service key, after its own rate limit has run.
 *
 * Soft-deleted users are treated as absent — their address is free again, and
 * a recovery code must not resurrect a deleted account.
 */
create or replace function public.auth_identity_user_id(
  p_channel  text,
  p_identity text
)
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select u.id
    from auth.users u
   where u.deleted_at is null
     and (
       (
         p_channel = 'email'
         and u.email is not null
         and lower(u.email) = lower(btrim(coalesce(p_identity, '')))
         and btrim(coalesce(p_identity, '')) <> ''
       )
       or (
         p_channel in ('sms', 'whatsapp')
         and u.phone is not null
         -- Compared digit-only: GoTrue stores 919876543210 while clients send
         -- +91 98765 43210, and both name the same person.
         and regexp_replace(u.phone, '\D', '', 'g')
             = regexp_replace(coalesce(p_identity, ''), '\D', '', 'g')
         and regexp_replace(coalesce(p_identity, ''), '\D', '', 'g') <> ''
       )
     )
   order by u.created_at
   limit 1;
$$;

comment on function public.auth_identity_user_id(text, text) is
  'Service-role only: resolves an email/phone to an existing auth user id, or null.';

revoke all on function public.auth_identity_user_id(text, text) from public;
revoke all on function public.auth_identity_user_id(text, text) from anon, authenticated;
grant execute on function public.auth_identity_user_id(text, text) to service_role;
