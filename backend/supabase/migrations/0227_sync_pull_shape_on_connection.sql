-- ============================================================================
--  0227 — the partner's API shape belongs on the connection, not on the call
--
--  `pull` accepted `path`, `list_key` and `id_path` in the request body, so a
--  staff member triggering a pull by hand could describe the partner's API.
--  But the scheduled pull (`pull_all`, which is what cron actually runs)
--  cannot pass them — it iterates connections and has nowhere to read them
--  from. So every automatic pull silently used the defaults: `/users`, a
--  `data` list key, and an `id` field.
--
--  For a partner whose records are keyed on anything else — `member_ref`,
--  `user_uuid`, `customer_id` — every scheduled pull would fail with "record
--  has no external id", while a manual pull with the right parameters worked
--  perfectly. That is the worst shape of bug: it works when you test it and
--  fails when nobody is watching.
--
--  Found by pointing the sync at a mock partner that deliberately uses
--  different field names, which is the only way this could surface without a
--  real partner connected.
--
--  These three are properties of the partner, so they live with the partner.
--  The request body may still override them for a one-off, which is useful
--  while working out what a new partner's API actually looks like.
-- ============================================================================

begin;

alter table public.sync_connections
  add column if not exists pull_path text not null default '/users',
  add column if not exists list_key  text not null default 'data',
  add column if not exists id_path   text not null default 'id';

comment on column public.sync_connections.pull_path is
  'Path on the partner API that lists members, appended to base_url. Default /users.';
comment on column public.sync_connections.list_key is
  'Key holding the array in the partner''s list response. A bare array is also accepted. Default "data".';
comment on column public.sync_connections.id_path is
  'Field on each partner record holding their stable member id — the value bound in sync_identity_links. Default "id". Getting this wrong makes every record fail with "record has no external id"; see migration 0227.';

commit;
