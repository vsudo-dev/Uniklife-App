-- ============================================================================
--  0145_devices_stable_id.sql
--  A stable per-install id, so push enrolment can be revoked and stay revoked.
--
--  The recovery added alongside web push could not tell two different situations
--  apart, because in the browser they look identical — permission granted, no
--  subscription:
--
--    a) the push service rotated the subscription  → must re-subscribe
--    b) the member switched push off               → must NOT re-subscribe
--
--  Treating every case as (a) meant turning push off survived exactly until the
--  next page load, and removing another device from this screen was undone the
--  next time that device opened the app.
--
--  An endpoint cannot resolve this: it changes on rotation, and it is the very
--  thing that is missing. A stable id that belongs to the browser profile can.
--  The `devices` row then IS the intent — a row means "this install should be
--  enrolled", its absence means "it should not" — which also makes revoking a
--  remote device real, because that device can see its own row is gone.
--
--  Nullable, with a partial unique index: Expo rows and any web rows written
--  before this have no device_id and are left alone.
-- ============================================================================

alter table public.devices
  add column if not exists device_id text;

comment on column public.devices.device_id is
  'Stable per-install id from the client (localStorage). One row per device; its presence is the enrolment intent.';

create unique index if not exists devices_user_device_idx
  on public.devices (user_id, device_id)
  where device_id is not null;
