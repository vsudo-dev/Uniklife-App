-- Per-user settings (preferences, privacy, security flags, locale).
-- Realtime-enabled so Settings screens stay in sync across devices.

create table if not exists user_settings (
  user_id              uuid primary key references profiles(id) on delete cascade,
  -- General preferences
  notifications_enabled boolean not null default true,
  toast_sound           boolean not null default true,
  private_profile       boolean not null default false,
  -- Security
  login_alerts          boolean not null default true,
  twofa_enabled         boolean not null default false,
  passkey_enabled       boolean not null default false,
  recovery_saved        boolean not null default false,
  -- Privacy visibility
  show_email            boolean not null default false,
  show_phone            boolean not null default false,
  show_location         boolean not null default true,
  searchable            boolean not null default true,
  activity_visible      boolean not null default true,
  read_receipts         boolean not null default true,
  ai_history            boolean not null default true,
  -- Consent
  marketing_consent     boolean not null default false,
  analytics_consent     boolean not null default true,
  ai_training_consent   boolean not null default false,
  -- Language & region
  locale                text not null default 'en',
  native_lang           text not null default 'te',
  currency              text not null default 'INR',
  timezone              text not null default 'Asia/Kolkata',
  region                text not null default 'India',
  number_format         text not null default 'in',
  date_format           text not null default 'DD/MM/YYYY',
  measure               text not null default 'Metric',
  show_original         boolean not null default true,
  -- Sync prefs
  background_sync       boolean not null default true,
  wifi_only_sync        boolean not null default false,
  low_power_sync        boolean not null default false,
  auto_download         boolean not null default true,
  conflict_strategy     text not null default 'last_write',
  updated_at            timestamptz not null default now()
);

alter table user_settings enable row level security;

drop policy if exists p_user_settings_own on user_settings;
create policy p_user_settings_own on user_settings for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Staff read for support
do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where p.proname = 'is_platform_staff' and n.nspname = 'public'
  ) then
    execute $pol$
      create policy p_user_settings_staff on user_settings for select
        using (is_platform_staff(auth.uid()))
    $pol$;
  end if;
exception when duplicate_object then null;
end $$;

grant select, insert, update on user_settings to authenticated;

-- Auto-create settings row for new profiles
create or replace function public.ensure_user_settings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into user_settings (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_profiles_user_settings on profiles;
create trigger trg_profiles_user_settings
  after insert on profiles
  for each row execute function public.ensure_user_settings();

-- Backfill existing profiles
insert into user_settings (user_id)
select id from profiles
on conflict (user_id) do nothing;

-- Realtime
do $$
begin
  alter publication supabase_realtime add table user_settings;
exception when duplicate_object then null;
end $$;

-- Touch updated_at
create or replace function public.touch_user_settings()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_user_settings_touch on user_settings;
create trigger trg_user_settings_touch
  before update on user_settings
  for each row execute function public.touch_user_settings();
