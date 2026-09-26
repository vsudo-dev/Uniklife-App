-- ============================================================================
--  0042_platform_auth_config.sql
--  Platform-wide member authentication methods + mandatory factors.
--  Admin Security page owns writes; login + settings read publicly
--  (anon can read so the login screen knows which methods to show).
-- ============================================================================

create table if not exists public.platform_auth_config (
  id                    uuid primary key default gen_random_uuid(),
  scope                 text not null default 'global'
                          check (scope = 'global'),
  -- Sign-in / signup methods (enabled for the platform)
  email_password        boolean not null default true,
  email_otp             boolean not null default true,
  phone_otp             boolean not null default true,
  whatsapp_otp          boolean not null default false,
  google_oauth          boolean not null default true,
  -- Strong auth
  passkeys_enabled      boolean not null default true,
  totp_2fa_enabled      boolean not null default true,
  -- When true and the method is enabled, every member must enroll
  passkeys_required     boolean not null default false,
  totp_2fa_required     boolean not null default false,
  phone_required        boolean not null default false,
  updated_at            timestamptz not null default now(),
  updated_by            uuid references public.profiles(id) on delete set null
);

create unique index if not exists platform_auth_config_global_uidx
  on public.platform_auth_config ((scope))
  where scope = 'global';

insert into public.platform_auth_config (scope)
select 'global'
where not exists (select 1 from public.platform_auth_config where scope = 'global');

-- User passkeys (WebAuthn credentials owned by the member)
create table if not exists public.user_passkeys (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  credential_id   text not null,
  public_key      text not null,
  counter         bigint not null default 0,
  transports      text[] not null default '{}',
  label           text not null default 'Passkey',
  aaguid          text,
  created_at      timestamptz not null default now(),
  last_used_at    timestamptz,
  unique (user_id, credential_id)
);

create index if not exists user_passkeys_user_idx on public.user_passkeys (user_id);

-- Extra security columns on user_settings
alter table public.user_settings
  add column if not exists totp_factor_id text,
  add column if not exists totp_verified_at timestamptz,
  add column if not exists phone_linked boolean not null default false,
  add column if not exists email_otp_preferred boolean not null default false;

-- RLS -----------------------------------------------------------------------
alter table public.platform_auth_config enable row level security;
alter table public.user_passkeys enable row level security;

drop policy if exists p_auth_config_read on public.platform_auth_config;
create policy p_auth_config_read on public.platform_auth_config
  for select to anon, authenticated
  using (true);

drop policy if exists p_auth_config_write on public.platform_auth_config;
create policy p_auth_config_write on public.platform_auth_config
  for all to authenticated
  using (
    public.has_platform_permission('security.configure')
    or public.has_platform_permission('security.write')
    or public.is_platform_staff()
  )
  with check (
    public.has_platform_permission('security.configure')
    or public.has_platform_permission('security.write')
    or public.is_platform_staff()
  );

drop policy if exists p_user_passkeys_own on public.user_passkeys;
create policy p_user_passkeys_own on public.user_passkeys
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select on public.platform_auth_config to anon, authenticated;
grant insert, update on public.platform_auth_config to authenticated;
grant select, insert, update, delete on public.user_passkeys to authenticated;

-- Realtime so admin toggles + passkey list stay live
do $$
begin
  alter publication supabase_realtime add table public.platform_auth_config;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.user_passkeys;
exception when duplicate_object then null;
end $$;
