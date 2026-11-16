-- ============================================================================
--  0022_monetization.sql — plans, coupons, comps, payment gateways, payments
-- ============================================================================

create table if not exists subscription_plans (
  id              uuid primary key default gen_random_uuid(),
  key             text not null unique,
  name            text not null,
  tagline         text not null default '',
  monthly         numeric(12,2),          -- null = custom/contact sales
  yearly          numeric(12,2),
  popular         boolean not null default false,
  ai_credits      text not null default '',
  storage         text not null default '',
  highlights      jsonb not null default '[]'::jsonb,
  sort_order      int not null default 0,
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists subscription_plans_active_idx
  on subscription_plans (active, sort_order);

create table if not exists billing_coupons (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique,
  kind                text not null check (kind in ('percent', 'flat')),
  value               numeric(12,2) not null,
  applies_to          text not null default 'all',  -- all | plan key
  active              boolean not null default true,
  uses                int not null default 0,
  max_uses            int,                          -- null = unlimited global
  max_uses_per_user   int not null default 1,       -- 1 = single-use per person
  allowed_emails      text[] not null default '{}', -- empty = anyone; else whitelist
  starts_at           timestamptz not null default now(),
  expires_at          timestamptz,
  note                text not null default '',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists billing_coupons_code_idx on billing_coupons (code);

create table if not exists coupon_redemptions (
  id           uuid primary key default gen_random_uuid(),
  coupon_id    uuid not null references billing_coupons(id) on delete cascade,
  user_id      uuid references profiles(id) on delete set null,
  email        text,
  plan_key     text,
  payment_id   uuid,
  created_at   timestamptz not null default now()
);

create index if not exists coupon_redemptions_user_idx
  on coupon_redemptions (coupon_id, user_id);

create table if not exists complimentary_memberships (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  email        text not null,
  user_id      uuid references profiles(id) on delete set null,
  plan_key     text not null,
  months       int not null default 12,
  reason       text not null default '',
  active       boolean not null default true,
  starts_at    timestamptz not null default now(),
  expires_at   timestamptz,
  granted_by   uuid references profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);

create index if not exists comps_email_idx on complimentary_memberships (email);

create table if not exists payment_gateways (
  id               uuid primary key default gen_random_uuid(),
  vendor           text not null, -- razorpay | cashfree | phonepe | payu | stripe | paypal | instamojo | paytm | custom
  name             text not null,
  enabled          boolean not null default false,
  is_default       boolean not null default false,
  mode             text not null default 'test' check (mode in ('test', 'live')),
  public_key       text,
  secret_key       text,
  webhook_secret   text,
  merchant_id      text,
  config           jsonb not null default '{}'::jsonb,
  last_test_at     timestamptz,
  last_test_ok     boolean,
  last_test_error  text,
  notes            text not null default '',
  sort_order       int not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create unique index if not exists payment_gateways_one_default
  on payment_gateways ((true))
  where is_default;

create table if not exists payments (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid references profiles(id) on delete set null,
  email            text,
  plan_key         text not null,
  cycle            text not null check (cycle in ('monthly', 'yearly')),
  amount_inr       numeric(12,2) not null default 0,
  discount_inr     numeric(12,2) not null default 0,
  currency         text not null default 'INR',
  status           text not null default 'pending'
                   check (status in ('pending', 'success', 'failed', 'refunded', 'disputed', 'comp')),
  gateway_id       uuid references payment_gateways(id) on delete set null,
  gateway_vendor   text,
  coupon_code      text,
  external_id      text,
  method           text,
  meta             jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists payments_user_idx on payments (user_id, created_at desc);
create index if not exists payments_status_idx on payments (status, created_at desc);

create table if not exists user_subscriptions (
  user_id          uuid primary key references profiles(id) on delete cascade,
  plan_key         text not null default 'free',
  cycle            text not null default 'monthly',
  status           text not null default 'active'
                   check (status in ('active', 'past_due', 'canceled', 'comp', 'trialing')),
  source           text not null default 'checkout', -- checkout | comp | admin
  current_period_end timestamptz,
  coupon_code      text,
  gateway_vendor   text,
  meta             jsonb not null default '{}'::jsonb,
  updated_at       timestamptz not null default now(),
  created_at       timestamptz not null default now()
);

-- Seed default plans (upsert by key)
insert into subscription_plans (key, name, tagline, monthly, yearly, popular, ai_credits, storage, highlights, sort_order)
values
  ('free', 'Free', 'Everything to get your business online', 0, 0, false, '100 / mo', '2 GB',
   '["Business profile & feed","Marketplace & messaging","Communities & basic search","Limited AI (100 credits)"]'::jsonb, 0),
  ('starter', 'Starter', 'Start selling and get found', 499, 4790, false, '500 / mo', '20 GB',
   '["Everything in Free","Product catalogue","Business insights + basic CRM","Priority search + custom URL","Verification request"]'::jsonb, 1),
  ('professional', 'Professional', 'Grow faster with AI & automation', 1499, 14390, true, '2,000 / mo', '100 GB',
   '["Everything in Starter","Unlimited products & services","AI Business Advisor","Advanced analytics + reports","Lead management + automation","Courses & events"]'::jsonb, 2),
  ('business', 'Business', 'Scale your whole team', 3999, 38390, false, '10,000 / mo', '1 TB',
   '["Everything in Professional","Team, roles & branches","Advanced CRM + sales pipeline","Workflow automation + API","Premium badge & priority","Bulk upload + catalog downloads"]'::jsonb, 3),
  ('enterprise', 'Enterprise', 'Custom, secure and dedicated', null, null, false, 'Unlimited', 'Unlimited',
   '["Everything in Business","Unlimited team + SSO","Private AI + custom domain","Enterprise analytics + compliance","Dedicated success manager","SLA + audit logs"]'::jsonb, 4)
on conflict (key) do nothing;

-- RLS
alter table subscription_plans enable row level security;
alter table billing_coupons enable row level security;
alter table coupon_redemptions enable row level security;
alter table complimentary_memberships enable row level security;
alter table payment_gateways enable row level security;
alter table payments enable row level security;
alter table user_subscriptions enable row level security;

-- Plans: public read active; auth write
drop policy if exists p_plans_read on subscription_plans;
create policy p_plans_read on subscription_plans for select using (active = true or auth.uid() is not null);
drop policy if exists p_plans_write on subscription_plans;
create policy p_plans_write on subscription_plans for all to authenticated
  using (auth.uid() is not null) with check (auth.uid() is not null);

-- Coupons: authenticated can read active for redeem; write for admin
drop policy if exists p_coupons_read on billing_coupons;
create policy p_coupons_read on billing_coupons for select to authenticated using (true);
drop policy if exists p_coupons_write on billing_coupons;
create policy p_coupons_write on billing_coupons for all to authenticated
  using (auth.uid() is not null) with check (auth.uid() is not null);

drop policy if exists p_coupon_red_all on coupon_redemptions;
create policy p_coupon_red_all on coupon_redemptions for all to authenticated
  using (auth.uid() is not null) with check (auth.uid() is not null);

drop policy if exists p_comps_all on complimentary_memberships;
create policy p_comps_all on complimentary_memberships for all to authenticated
  using (auth.uid() is not null) with check (auth.uid() is not null);

drop policy if exists p_gateways_all on payment_gateways;
create policy p_gateways_all on payment_gateways for all to authenticated
  using (auth.uid() is not null) with check (auth.uid() is not null);

-- Payments: users see own; admin sees all via authenticated (email-gated UI)
drop policy if exists p_payments_read on payments;
create policy p_payments_read on payments for select to authenticated
  using (user_id = auth.uid() or auth.uid() is not null);
drop policy if exists p_payments_write on payments;
create policy p_payments_write on payments for all to authenticated
  using (auth.uid() is not null) with check (auth.uid() is not null);

drop policy if exists p_subs_own on user_subscriptions;
create policy p_subs_own on user_subscriptions for select to authenticated
  using (user_id = auth.uid() or auth.uid() is not null);
drop policy if exists p_subs_write on user_subscriptions;
create policy p_subs_write on user_subscriptions for all to authenticated
  using (auth.uid() is not null) with check (auth.uid() is not null);

grant select on subscription_plans to anon, authenticated;
grant select, insert, update, delete on subscription_plans to authenticated;
grant select, insert, update, delete on billing_coupons to authenticated;
grant select, insert, update, delete on coupon_redemptions to authenticated;
grant select, insert, update, delete on complimentary_memberships to authenticated;
grant select, insert, update, delete on payment_gateways to authenticated;
grant select, insert, update, delete on payments to authenticated;
grant select, insert, update, delete on user_subscriptions to authenticated;
