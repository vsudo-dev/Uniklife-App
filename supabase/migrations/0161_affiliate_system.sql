-- ============================================================================
--  0161_affiliate_system.sql
--  Multi-Pillar Affiliate & Partner System:
--  Courses, Events, Memberships, and Programmes with course-wise commissions,
--  direct payment links, partner onboarding, and payout settlement.
-- ============================================================================

-- 1. Affiliate Partners (members enrolled as affiliates)
create table if not exists public.affiliate_partners (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles(id) on delete cascade,
  code                text not null unique,
  status              text not null default 'active'
    check (status in ('pending', 'active', 'suspended', 'rejected')),
  tier                text not null default 'standard'
    check (tier in ('standard', 'pro_ambassador', 'vip_partner')),
  payout_method       text not null default 'upi'
    check (payout_method in ('upi', 'bank')),
  payout_upi          text,
  payout_bank_name    text,
  payout_bank_acc     text,
  payout_bank_ifsc    text,
  payout_beneficiary  text,
  pan_or_gst          text,
  total_earned_inr    numeric(12,2) not null default 0,
  total_paid_inr      numeric(12,2) not null default 0,
  pending_balance_inr numeric(12,2) not null default 0,
  approved_at         timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists idx_affiliate_partners_user on public.affiliate_partners (user_id);
create index if not exists idx_affiliate_partners_code on public.affiliate_partners (code);
create index if not exists idx_affiliate_partners_status on public.affiliate_partners (status);

-- 2. Multi-Pillar Affiliate Campaigns
create table if not exists public.affiliate_campaigns (
  id                    uuid primary key default gen_random_uuid(),
  slug                  text not null unique,
  title                 text not null,
  description           text,
  target_type           text not null
    check (target_type in ('course', 'event', 'membership', 'programme', 'platform')),
  target_id             uuid,
  target_slug           text,
  commission_type       text not null default 'percentage'
    check (commission_type in ('percentage', 'flat')),
  commission_value      numeric(10,2) not null default 20.00,
  price_inr             numeric(12,2) not null default 0,
  payment_link_url      text,
  badge_label           text,
  cover_url             text,
  is_active             boolean not null default true,
  requires_application  boolean not null default false,
  swipe_headline        text,
  swipe_body            text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index if not exists idx_affiliate_campaigns_type on public.affiliate_campaigns (target_type, is_active);
create index if not exists idx_affiliate_campaigns_target on public.affiliate_campaigns (target_id);

-- 3. Affiliate Conversions / Attributions Ledger
create table if not exists public.affiliate_conversions (
  id                    uuid primary key default gen_random_uuid(),
  partner_id            uuid not null references public.affiliate_partners(id) on delete cascade,
  campaign_id           uuid references public.affiliate_campaigns(id) on delete set null,
  target_type           text not null,
  target_id             uuid,
  buyer_id              uuid references public.profiles(id) on delete set null,
  buyer_name            text,
  buyer_email           text,
  order_id              text,
  payment_id            text,
  sale_amount_inr       numeric(12,2) not null default 0,
  commission_amount_inr numeric(12,2) not null default 0,
  commission_rate_snapshot text,
  status                text not null default 'pending'
    check (status in ('pending', 'approved', 'paid', 'cancelled')),
  notes                 text,
  created_at            timestamptz not null default now(),
  approved_at           timestamptz
);

create index if not exists idx_affiliate_conversions_partner on public.affiliate_conversions (partner_id, created_at desc);
create index if not exists idx_affiliate_conversions_status on public.affiliate_conversions (status);
create index if not exists idx_affiliate_conversions_order on public.affiliate_conversions (order_id);

-- 4. Affiliate Payout Settlements
create table if not exists public.affiliate_payouts (
  id                uuid primary key default gen_random_uuid(),
  partner_id        uuid not null references public.affiliate_partners(id) on delete cascade,
  amount_inr        numeric(12,2) not null check (amount_inr > 0),
  status            text not null default 'requested'
    check (status in ('requested', 'processing', 'completed', 'rejected')),
  payout_channel    text not null default 'upi',
  payout_address    text not null,
  transaction_ref   text,
  rejection_reason  text,
  requested_at      timestamptz not null default now(),
  processed_at      timestamptz,
  settled_by        uuid references public.profiles(id) on delete set null
);

create index if not exists idx_affiliate_payouts_partner on public.affiliate_payouts (partner_id, requested_at desc);
create index if not exists idx_affiliate_payouts_status on public.affiliate_payouts (status);

-- 5. Seed Starter Multi-Pillar Campaigns
insert into public.affiliate_campaigns (
  slug, title, description, target_type, commission_type, commission_value, price_inr, badge_label, swipe_headline, swipe_body
) values
  (
    'membership-pro',
    'Uniklife Pro Membership',
    'Annual & monthly growth pass with AI tools, direct B2B buyer leads, verified catalogue and club access.',
    'membership',
    'percentage',
    25.00,
    1499.00,
    '25% Recurring',
    'Scale your business with verified B2B leads & AI tools on Uniklife',
    'Join 10,000+ MSME founders accelerating their business with Uniklife Pro. Use my link for a special onboarding welcome.'
  ),
  (
    'membership-max',
    'Uniklife Max VIP Membership',
    'Elite tier with unrestricted AI quota, priority B2B matchmaking, premium event passes and verified trust badge.',
    'membership',
    'percentage',
    30.00,
    4999.00,
    '30% Recurring',
    'Unlock elite B2B growth and enterprise matchmaking',
    'Get complete access to Uniklife Max with unlimited AI models, custom business profile showcase and premium founder events.'
  ),
  (
    'course-export-101',
    'MSME Export & Global Trade Blueprint',
    'Complete masterclass on international documentation, buyer verification, letters of credit and customs clearance.',
    'course',
    'percentage',
    35.00,
    2999.00,
    '35% Commission',
    'Master global export trade and crack international buyers',
    'Step-by-step export roadmap for Indian manufacturers and traders. Enrol with my referral for direct trade checklists.'
  ),
  (
    'course-gst-compliance',
    'GST & Tax Optimization for Growing Businesses',
    'Practical accounting and taxation strategies for enterprise operators, input tax credit hacks and audit prep.',
    'course',
    'percentage',
    30.00,
    1999.00,
    '30% Commission',
    'Save taxes legally and streamline your company GST audits',
    'Practical hands-on training for business owners and financial managers to master GST compliance effortlessly.'
  ),
  (
    'event-national-summit',
    'Uniklife National MSME Founders Summit 2026',
    'Flagship 2-day conference with 500+ industrial CEOs, keynote investors, buyer-seller meet and gala awards.',
    'event',
    'flat',
    500.00,
    2499.00,
    '₹500 / Ticket',
    'Join 500+ industrial leaders at the National MSME Summit',
    'Network with enterprise buyers, venture funds and peer founders in person. Book your seat with my exclusive partner link.'
  ),
  (
    'programme-boss-cohort',
    'BOSS Mastermind Programme (Business Operations & Scale System)',
    'High-intensity 90-day accelerator cohort for manufacturing and enterprise leaders looking to 10X production efficiency.',
    'programme',
    'flat',
    5000.00,
    35000.00,
    '₹5,000 Flat',
    'Take your factory and operations to the next level with BOSS',
    'An exclusive executive programme for founders ready to automate management, boost margins, and build scalable systems.'
  )
on conflict (slug) do nothing;

-- 6. RLS Policies
alter table public.affiliate_partners enable row level security;
alter table public.affiliate_campaigns enable row level security;
alter table public.affiliate_conversions enable row level security;
alter table public.affiliate_payouts enable row level security;

-- Public read for active campaigns
drop policy if exists p_affiliate_campaigns_read on public.affiliate_campaigns;
create policy p_affiliate_campaigns_read on public.affiliate_campaigns
  for select to authenticated, anon
  using (is_active = true or public.is_platform_staff());

-- Staff full control on campaigns
drop policy if exists p_affiliate_campaigns_staff on public.affiliate_campaigns;
create policy p_affiliate_campaigns_staff on public.affiliate_campaigns
  for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

-- Partner reads own profile; staff reads all
drop policy if exists p_affiliate_partners_read on public.affiliate_partners;
create policy p_affiliate_partners_read on public.affiliate_partners
  for select to authenticated
  using (user_id = auth.uid() or public.is_platform_staff());

drop policy if exists p_affiliate_partners_update on public.affiliate_partners;
create policy p_affiliate_partners_update on public.affiliate_partners
  for update to authenticated
  using (user_id = auth.uid() or public.is_platform_staff())
  with check (user_id = auth.uid() or public.is_platform_staff());

drop policy if exists p_affiliate_partners_staff on public.affiliate_partners;
create policy p_affiliate_partners_staff on public.affiliate_partners
  for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

-- Conversions: Partner can read own conversions; staff reads all
drop policy if exists p_affiliate_conversions_read on public.affiliate_conversions;
create policy p_affiliate_conversions_read on public.affiliate_conversions
  for select to authenticated
  using (
    exists (
      select 1 from public.affiliate_partners p
      where p.id = affiliate_conversions.partner_id and p.user_id = auth.uid()
    ) or public.is_platform_staff()
  );

drop policy if exists p_affiliate_conversions_staff on public.affiliate_conversions;
create policy p_affiliate_conversions_staff on public.affiliate_conversions
  for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

-- Payouts: Partner can read & insert own payouts; staff manages all
drop policy if exists p_affiliate_payouts_read on public.affiliate_payouts;
create policy p_affiliate_payouts_read on public.affiliate_payouts
  for select to authenticated
  using (
    exists (
      select 1 from public.affiliate_partners p
      where p.id = affiliate_payouts.partner_id and p.user_id = auth.uid()
    ) or public.is_platform_staff()
  );

drop policy if exists p_affiliate_payouts_insert on public.affiliate_payouts;
create policy p_affiliate_payouts_insert on public.affiliate_payouts
  for insert to authenticated
  with check (
    exists (
      select 1 from public.affiliate_partners p
      where p.id = affiliate_payouts.partner_id and p.user_id = auth.uid()
    )
  );

drop policy if exists p_affiliate_payouts_staff on public.affiliate_payouts;
create policy p_affiliate_payouts_staff on public.affiliate_payouts
  for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

-- 7. Helper Security Definer RPCs

-- Get or Create Partner Profile
create or replace function public.get_or_create_affiliate_partner(p_user_id uuid default auth.uid())
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := coalesce(p_user_id, auth.uid());
  v_partner public.affiliate_partners;
  v_code text;
  v_handle text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not authenticated');
  end if;

  select * into v_partner from public.affiliate_partners where user_id = v_uid limit 1;
  if v_partner.id is not null then
    return jsonb_build_object('ok', true, 'partner', to_jsonb(v_partner));
  end if;

  -- Derive initial affiliate code from profile handle, existing referral code, or random unique string
  select handle into v_handle from public.profiles where id = v_uid;
  select code into v_code from public.referral_codes where user_id = v_uid limit 1;

  if v_code is null or v_code = '' then
    if v_handle is not null and v_handle <> '' then
      v_code := upper(regexp_replace(v_handle, '[^A-Za-z0-9]', '', 'g'));
    else
      v_code := 'PARTNER-' || upper(substr(md5(random()::text), 1, 6));
    end if;
  end if;

  -- Ensure uniqueness
  if exists (select 1 from public.affiliate_partners where code = v_code) then
    v_code := v_code || '-' || upper(substr(md5(random()::text), 1, 4));
  end if;

  insert into public.affiliate_partners (user_id, code, status)
  values (v_uid, v_code, 'active')
  returning * into v_partner;

  return jsonb_build_object('ok', true, 'partner', to_jsonb(v_partner));
end;
$$;

grant execute on function public.get_or_create_affiliate_partner(uuid) to authenticated;

-- Record Affiliate Conversion
create or replace function public.record_affiliate_conversion(
  p_affiliate_code text,
  p_campaign_slug text,
  p_order_id text,
  p_sale_amount numeric,
  p_buyer_id uuid default null,
  p_buyer_email text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_partner public.affiliate_partners;
  v_campaign public.affiliate_campaigns;
  v_comm numeric(12,2) := 0;
  v_conv_id uuid;
begin
  select * into v_partner from public.affiliate_partners
  where code = upper(trim(p_affiliate_code)) and status = 'active'
  limit 1;

  if v_partner.id is null then
    return jsonb_build_object('ok', false, 'error', 'Invalid or inactive affiliate code');
  end if;

  -- Prevent self-attribution
  if p_buyer_id is not null and v_partner.user_id = p_buyer_id then
    return jsonb_build_object('ok', false, 'error', 'Self referral prohibited');
  end if;

  -- Fetch campaign if supplied
  if p_campaign_slug is not null and p_campaign_slug <> '' then
    select * into v_campaign from public.affiliate_campaigns
    where slug = p_campaign_slug and is_active = true
    limit 1;
  end if;

  -- Calculate commission
  if v_campaign.id is not null then
    if v_campaign.commission_type = 'percentage' then
      v_comm := round((p_sale_amount * v_campaign.commission_value / 100.0), 2);
    else
      v_comm := v_campaign.commission_value;
    end if;
  else
    -- Default 20% commission
    v_comm := round((p_sale_amount * 0.20), 2);
  end if;

  -- Insert conversion
  insert into public.affiliate_conversions (
    partner_id, campaign_id, target_type, target_id,
    buyer_id, buyer_email, order_id, sale_amount_inr,
    commission_amount_inr, commission_rate_snapshot, status
  ) values (
    v_partner.id,
    v_campaign.id,
    coalesce(v_campaign.target_type, 'platform'),
    v_campaign.target_id,
    p_buyer_id,
    p_buyer_email,
    p_order_id,
    p_sale_amount,
    v_comm,
    case
      when v_campaign.id is not null then v_campaign.commission_value || ' (' || v_campaign.commission_type || ')'
      else '20% (default)'
    end,
    'pending'
  ) returning id into v_conv_id;

  -- Update partner balances
  update public.affiliate_partners
  set
    total_earned_inr = total_earned_inr + v_comm,
    pending_balance_inr = pending_balance_inr + v_comm,
    updated_at = now()
  where id = v_partner.id;

  return jsonb_build_object(
    'ok', true,
    'conversion_id', v_conv_id,
    'commission_earned', v_comm
  );
end;
$$;

grant execute on function public.record_affiliate_conversion(text, text, text, numeric, uuid, text) to authenticated, anon;
