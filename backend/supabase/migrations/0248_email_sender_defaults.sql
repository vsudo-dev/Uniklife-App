-- 0248_email_sender_defaults.sql
--
-- Give every email template a sender name and a reply-to, and make those the
-- defaults for templates created from now on.
--
--   From name: Uniklife Team
--   Reply-to:  info@uniklife.com
--
-- WHY THIS IS DATA AND NOT CODE
--   The columns, the Email Studio fields and the send path all already existed
--   — comm-gateway reads `row.from_name` / `row.reply_to` when it sends an
--   event. Every value was simply null, so every email went out with the
--   provider's bare address and no reply-to. The gap was the values, not the
--   plumbing.
--
-- WHY A REPLY-TO MATTERS BEYOND TIDINESS
--   Without one, a reply goes to the From address. Several of these templates
--   invite a reply in so many words ("Just reply to this email — we read every
--   one"), and that reply was landing on an address nobody watches. A
--   monitored reply-to also helps deliverability: mailbox providers read
--   replies as a positive engagement signal, and a domain whose mail is never
--   replied to looks more like bulk.
--
-- WHY ONLY THE EMAIL CHANNEL IS BACKFILLED
--   `from_name` and `reply_to` mean nothing for SMS or WhatsApp. The column
--   defaults below apply to any new row regardless of channel, which is
--   harmless — those send paths never read the fields — but there is no reason
--   to write values into existing rows where they are noise.

begin;

-- 1. New templates inherit the defaults.
alter table public.comm_templates
  alter column from_name set default 'Uniklife Team',
  alter column reply_to  set default 'info@uniklife.com';

-- 2. Existing email templates get them, without overwriting a deliberate
--    choice. `is null` rather than a blanket update: a template someone has
--    already pointed at a different reply-to is expressing an intent, and this
--    migration should not silently undo it. Empty string counts as unset.
update public.comm_templates
set from_name = 'Uniklife Team',
    updated_at = now()
where channel = 'email'
  and (from_name is null or btrim(from_name) = '');

update public.comm_templates
set reply_to = 'info@uniklife.com',
    updated_at = now()
where channel = 'email'
  and (reply_to is null or btrim(reply_to) = '');

comment on column public.comm_templates.from_name is
  'Display name on the From header, e.g. "Uniklife Team <info@uniklife.com>". Blank falls back to the provider default. Defaulted in 0248.';
comment on column public.comm_templates.reply_to is
  'Where replies go. Several templates invite a reply, so this should stay a monitored address. Defaulted in 0248.';

commit;
