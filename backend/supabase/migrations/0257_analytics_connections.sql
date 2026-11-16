-- ============================================================================
--  0257 — Analytics connections (Admin → Platform & Settings → Analytics)
--
--  One home for the web analytics the platform loads: Google Analytics 4, the
--  Meta Pixel (+ Graph / Conversions API token), and PostHog.
--
--  1. `system_settings` row `analytics` — PUBLIC identifiers only:
--       { "ga4":     { "enabled": bool, "measurementId": "G-…" },
--         "meta":    { "enabled": bool, "pixelId": "123…" },
--         "posthog": { "enabled": bool, "projectKey": "phc_…", "host": "https://…" } }
--     Every one of these is shipped to every browser in the page source anyway,
--     so the row is readable by everyone (the root layout reads it signed out).
--     Write: the existing staff policy from 0219 (`settings.configure`).
--     Seeded with the GA4 id previously set on the SEO screen (seo.ga4Id), so
--     moving the field does not switch GA off. The web also falls back to
--     seo.ga4Id at read time until this row carries a measurement id.
--
--  2. The Meta Graph API access token is a SECRET. It lives in Supabase Vault
--     under the name 'meta_graph_token' and is never returned to any client:
--       • analytics_set_meta_token(p_token)  — settings.configure; null/'' clears
--       • analytics_meta_token_status()      — settings.view; {set,last4,updated_at}
--     The analytics-connect edge function reads the value server-side through
--     the service_role-only `sync_read_secret` from 0225.
-- ============================================================================

begin;

insert into public.system_settings (key, value)
select
  'analytics',
  jsonb_build_object(
    'ga4', jsonb_build_object(
      'enabled', coalesce(nullif(trim(s.value->>'ga4Id'), ''), '') <> '',
      'measurementId', coalesce(nullif(trim(s.value->>'ga4Id'), ''), '')
    ),
    'meta', jsonb_build_object('enabled', false, 'pixelId', ''),
    'posthog', jsonb_build_object('enabled', false, 'projectKey', '', 'host', 'https://us.i.posthog.com')
  )
from (select (select value from public.system_settings where key = 'seo') as value) s
on conflict (key) do nothing;

drop policy if exists p_system_settings_analytics_read on public.system_settings;
create policy p_system_settings_analytics_read on public.system_settings
  for select
  using (key = 'analytics');

-- ---------------------------------------------------------------------------
--  Meta Graph API token — write / clear
-- ---------------------------------------------------------------------------
create or replace function public.analytics_set_meta_token(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, vault
as $$
declare
  v_id uuid;
  v_token text := nullif(trim(coalesce(p_token, '')), '');
begin
  if not coalesce(public.has_platform_permission('settings.configure'), false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select id into v_id from vault.secrets where name = 'meta_graph_token' limit 1;

  if v_token is null then
    if v_id is not null then
      delete from vault.secrets where id = v_id;
    end if;
    return jsonb_build_object('set', false, 'last4', null, 'updated_at', null);
  end if;

  if length(v_token) < 20 or v_token ~ '\s' then
    raise exception 'That does not look like a Graph API access token' using errcode = '22023';
  end if;

  if v_id is null then
    perform vault.create_secret(v_token, 'meta_graph_token', 'Meta Graph / Conversions API access token (Admin → Platform → Analytics)');
  else
    perform vault.update_secret(v_id, v_token);
  end if;

  return jsonb_build_object('set', true, 'last4', right(v_token, 4), 'updated_at', now());
end;
$$;

-- ---------------------------------------------------------------------------
--  Meta Graph API token — status only (never the value)
-- ---------------------------------------------------------------------------
create or replace function public.analytics_meta_token_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, vault
as $$
declare
  v_secret text;
  v_updated timestamptz;
begin
  if not coalesce(public.has_platform_permission('settings.view'), false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select decrypted_secret, updated_at into v_secret, v_updated
  from vault.decrypted_secrets
  where name = 'meta_graph_token'
  limit 1;

  if v_secret is null or v_secret = '' then
    return jsonb_build_object('set', false, 'last4', null, 'updated_at', null);
  end if;
  return jsonb_build_object('set', true, 'last4', right(v_secret, 4), 'updated_at', v_updated);
end;
$$;

-- "revoke from public" alone does NOT stop anon/authenticated on a Supabase
-- RPC — revoke by name, then grant only what is intended. Both functions check
-- the caller's staff permission themselves.
revoke all on function public.analytics_set_meta_token(text) from public;
revoke all on function public.analytics_set_meta_token(text) from anon;
revoke all on function public.analytics_meta_token_status() from public;
revoke all on function public.analytics_meta_token_status() from anon;
grant execute on function public.analytics_set_meta_token(text) to authenticated;
grant execute on function public.analytics_meta_token_status() to authenticated;

comment on function public.analytics_set_meta_token(text) is
  'Stores (or with null/empty clears) the Meta Graph API token in Vault as meta_graph_token. settings.configure only. Never returns the value. See 0257.';
comment on function public.analytics_meta_token_status() is
  'Whether the Meta Graph API token is set, its last 4 characters and when it changed. settings.view only. Never returns the value. See 0257.';

commit;
