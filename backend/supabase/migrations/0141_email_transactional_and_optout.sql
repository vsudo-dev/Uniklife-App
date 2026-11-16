-- ============================================================================
--  0141_email_transactional_and_optout.sql
--
--  Two gaps in the send path 0139/0140 introduced:
--
--  1. Nothing distinguished mail a member may refuse from mail they may not.
--     Every seeded template carries an "Unsubscribe" link in its footer, but
--     send-event delivered to any address without ever reading
--     notification_prefs — so the footer promised an opt-out the send path did
--     not honour. It cannot be honoured blindly either: nobody may opt out of
--     their own password reset, sign-in code or payment receipt.
--
--     comm_events.is_transactional draws that line. send-event checks the
--     member's notification_prefs.email only for events where it is false.
--
--  2. comm_logs had no status for "deliberately not sent". A suppressed send
--     logged as 'failed' would read as a provider outage in the logs view.
-- ============================================================================

alter table public.comm_events
  add column if not exists is_transactional boolean not null default false;

comment on column public.comm_events.is_transactional is
  'True = the member cannot opt out (security, billing, legal). False = honours notification_prefs.email.';

-- Security, billing and legal mail: always delivered.
update public.comm_events
   set is_transactional = true,
       updated_at = now()
 where key in (
   'otp_login', 'email_verify', 'password_reset', 'password_changed',
   'new_device_login', 'account_deleted',
   'subscription_started', 'subscription_renewed', 'subscription_cancelled',
   'subscription_expiring', 'trial_ending',
   'payment_succeeded', 'payment_failed', 'invoice_receipt',
   'order_confirmed', 'staff_invite'
 );

-- Everything else (welcome, follow-up, digests, announcements, social) stays
-- opt-out-able, which is the default the column ships with.

-- ---------------------------------------------------------------------------
-- Let the log record a suppressed send honestly.
-- ---------------------------------------------------------------------------
alter table public.comm_logs drop constraint if exists comm_logs_status_check;
alter table public.comm_logs add constraint comm_logs_status_check
  check (status in (
    'queued', 'sent', 'delivered', 'failed', 'bounced',
    'opened', 'clicked', 'test_ok', 'test_fail', 'skipped'
  ));
