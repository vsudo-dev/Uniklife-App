-- ============================================================================
--  0144_notification_log_push.sql
--
--  The delivery dashboard could never show a push outcome.
--
--  comm_logs.channel has allowed only ('email','whatsapp','sms','system') since
--  0021, so a push attempt was unloggable — and send-notification duly never
--  tried. The new Notification center reads its per-channel counts from
--  comm_logs, which meant the Push tile read 0 sent no matter how many
--  notifications had actually been delivered to a device.
--
--  Same for suppressed channels: the fan-out reported "skipped — channel_off"
--  in its response but wrote no row, so the dashboard's skipped counts were
--  permanently zero and the most common support question ("why did I not get
--  an email?") had no record to answer it from.
-- ============================================================================

alter table public.comm_logs drop constraint if exists comm_logs_channel_check;
alter table public.comm_logs add constraint comm_logs_channel_check
  check (channel in ('email', 'whatsapp', 'sms', 'push', 'system'));

-- Suppressed rows are written for every channel of every notification, so the
-- dashboard's default view filters them out and the index keeps that cheap.
create index if not exists comm_logs_channel_status_idx
  on public.comm_logs (channel, status, created_at desc);
