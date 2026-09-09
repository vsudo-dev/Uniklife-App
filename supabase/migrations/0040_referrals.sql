-- Invite & Earn / referral program
-- Program settings, personal codes, invites, earnings ledger, milestones.

create type referral_invite_status as enum (
  'pending',
  'signed_up',
  'activated',
  'rewarded',
  'rejected'
);

create type referral_earning_kind as enum (
  'signup',
  'activated',
  'milestone',
  'gift',
  'cash',
  'bonus'
);

create type referral_earning_status as enum (
  'pending',
  'approved',
  'paid',
  'cancelled'
);

-- Personal invite code per user
create table if not exists referral_codes (
  user_id     uuid primary key references profiles(id) on delete cascade,
  code        text not null unique,
  created_at  timestamptz not null default now(),
  constraint referral_codes_code_format check (code ~ '^[A-Z0-9-]{4,24}$')
);

create index if not exists referral_codes_code_idx on referral_codes (code);

-- Invite events (clicks optional later; rows created on share or signup)
create table if not exists referral_invites (
  id            uuid primary key default gen_random_uuid(),
  referrer_id   uuid not null references profiles(id) on delete cascade,
  code          text not null,
  invitee_email text,
  invitee_id    uuid references profiles(id) on delete set null,
  status        referral_invite_status not null default 'pending',
  signed_up_at  timestamptz,
  activated_at  timestamptz,
  reward_inr    numeric(12,2) not null default 0,
  gift_label    text,
  note          text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists referral_invites_referrer_idx on referral_invites (referrer_id, created_at desc);
create index if not exists referral_invites_invitee_idx on referral_invites (invitee_id);
create index if not exists referral_invites_code_idx on referral_invites (code);

-- Earnings ledger (cash + gifts)
create table if not exists referral_earnings (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles(id) on delete cascade,
  invite_id   uuid references referral_invites(id) on delete set null,
  kind        referral_earning_kind not null default 'bonus',
  amount_inr  numeric(12,2) not null default 0,
  gift_label  text,
  description text not null default '',
  status      referral_earning_status not null default 'pending',
  created_at  timestamptz not null default now()
);

create index if not exists referral_earnings_user_idx on referral_earnings (user_id, created_at desc);

-- Milestone catalog (admin-configurable challenges)
create table if not exists referral_milestones (
  id                  uuid primary key default gen_random_uuid(),
  title               text not null,
  required_activated  int not null default 1 check (required_activated > 0),
  reward_label        text not null default '',
  reward_inr          numeric(12,2) not null default 0,
  gift_label          text,
  sort_order          int not null default 0,
  active              boolean not null default true,
  created_at          timestamptz not null default now()
);

-- Program config lives in system_settings.key = 'referral_program'
insert into system_settings (key, value)
values (
  'referral_program',
  jsonb_build_object(
    'enabled', true,
    'heroTitle', 'Invite businesses. Earn together.',
    'heroSubtitle', 'Share Uniklife with founders you trust — when they join and activate, you both earn cash and gifts.',
    'perSignupInr', 100,
    'perActivatedInr', 400,
    'inviteeBonusLabel', '7 days Premium free',
    'defaultGiftLabel', 'Premium days + AI credits',
    'currency', 'INR',
    'termsPath', '/content/legal/referral-terms',
    'privacyPath', '/content/legal/privacy',
    'endPageTitle', 'You''re invited to Uniklife',
    'endPageBody', 'India''s business network — marketplace, CRM, communities and growth tools. Join free with this invite.',
    'endPageCta', 'Accept invite & join free'
  )
)
on conflict (key) do nothing;

-- Public read + authenticated write for referral program settings (admin panel)
drop policy if exists p_system_settings_referral_read on system_settings;
create policy p_system_settings_referral_read on system_settings
  for select using (key = 'referral_program');

drop policy if exists p_system_settings_referral_write on system_settings;
create policy p_system_settings_referral_write on system_settings
  for all
  using (key = 'referral_program' and auth.uid() is not null)
  with check (key = 'referral_program' and auth.uid() is not null);

insert into referral_milestones (title, required_activated, reward_label, reward_inr, gift_label, sort_order)
values
  ('First 5 activated', 5, '1 month Premium free', 0, '1 month Premium', 1),
  ('25 activated', 25, '₹2,500 bonus + marketplace boost', 2500, '7-day marketplace boost', 2),
  ('100 activated', 100, 'Business Ambassador kit', 5000, 'Ambassador badge + kit', 3)
on conflict do nothing;

alter table referral_codes enable row level security;
alter table referral_invites enable row level security;
alter table referral_earnings enable row level security;
alter table referral_milestones enable row level security;

-- Codes: anyone can resolve a code (for invite landing); users manage own code
drop policy if exists p_referral_codes_read on referral_codes;
create policy p_referral_codes_read on referral_codes for select using (true);

drop policy if exists p_referral_codes_write on referral_codes;
create policy p_referral_codes_write on referral_codes for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Invites: referrer sees own; invitee sees own row; staff via service role
drop policy if exists p_referral_invites_read on referral_invites;
create policy p_referral_invites_read on referral_invites for select using (
  referrer_id = auth.uid() or invitee_id = auth.uid()
);

drop policy if exists p_referral_invites_insert on referral_invites;
create policy p_referral_invites_insert on referral_invites for insert
  with check (referrer_id = auth.uid());

drop policy if exists p_referral_invites_update on referral_invites;
create policy p_referral_invites_update on referral_invites for update
  using (referrer_id = auth.uid() or invitee_id = auth.uid());

-- Earnings: own only
drop policy if exists p_referral_earnings_read on referral_earnings;
create policy p_referral_earnings_read on referral_earnings for select using (user_id = auth.uid());

drop policy if exists p_referral_earnings_insert on referral_earnings;
create policy p_referral_earnings_insert on referral_earnings for insert
  with check (user_id = auth.uid());

-- Milestones public read
drop policy if exists p_referral_milestones_read on referral_milestones;
create policy p_referral_milestones_read on referral_milestones for select using (true);

-- Staff full access via existing is_platform_staff when available
do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where p.proname = 'is_platform_staff' and n.nspname = 'public'
  ) then
    execute $pol$
      create policy p_referral_codes_staff on referral_codes for all
        using (is_platform_staff(auth.uid()))
        with check (is_platform_staff(auth.uid()))
    $pol$;
    execute $pol$
      create policy p_referral_invites_staff on referral_invites for all
        using (is_platform_staff(auth.uid()))
        with check (is_platform_staff(auth.uid()))
    $pol$;
    execute $pol$
      create policy p_referral_earnings_staff on referral_earnings for all
        using (is_platform_staff(auth.uid()))
        with check (is_platform_staff(auth.uid()))
    $pol$;
    execute $pol$
      create policy p_referral_milestones_staff on referral_milestones for all
        using (is_platform_staff(auth.uid()))
        with check (is_platform_staff(auth.uid()))
    $pol$;
  end if;
exception when duplicate_object then null;
end $$;

-- Helper: ensure every profile can get a code
create or replace function ensure_referral_code(uid uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  existing text;
  generated text;
  base text;
begin
  select code into existing from referral_codes where user_id = uid;
  if existing is not null then return existing; end if;

  select upper(regexp_replace(coalesce(handle, split_part(name, ' ', 1), 'USER'), '[^a-zA-Z0-9]', '', 'g'))
    into base from profiles where id = uid;
  if base is null or length(base) < 3 then base := 'UB'; end if;
  base := left(base, 10);

  generated := base || '-' || upper(substr(replace(uid::text, '-', ''), 1, 4));
  begin
    insert into referral_codes (user_id, code) values (uid, generated);
  exception when unique_violation then
    generated := 'UB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    insert into referral_codes (user_id, code) values (uid, generated)
      on conflict (user_id) do update set code = excluded.code
      returning code into generated;
  end;
  return generated;
end;
$$;

grant execute on function ensure_referral_code(uuid) to authenticated, anon;
