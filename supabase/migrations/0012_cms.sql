-- ============================================================================
--  0012_cms.sql — platform CMS documents (pages, blog, help, legal, banners, email)
--
--  Admin UI at /admin/cms. Feed flip showcase stays in system_settings.feed_promo
--  and is edited from the same CMS console. Published rows are public-readable.
-- ============================================================================

create table if not exists cms_documents (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null
               check (kind in ('page', 'blog', 'help', 'legal', 'banner', 'email')),
  slug         text not null,
  title        text not null,
  summary      text not null default '',
  body         text not null default '',
  status       text not null default 'draft'
               check (status in ('draft', 'published', 'archived')),
  image_url    text,
  href         text,
  cta_label    text,
  sort_order   int not null default 0,
  meta         jsonb not null default '{}'::jsonb,
  published_at timestamptz,
  created_by   uuid references profiles(id) on delete set null,
  updated_by   uuid references profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (kind, slug)
);

create index if not exists cms_documents_kind_status_idx
  on cms_documents (kind, status, sort_order, updated_at desc);

create index if not exists cms_documents_published_idx
  on cms_documents (status, published_at desc)
  where status = 'published';

alter table cms_documents enable row level security;

-- Public (and anon) may read published content only.
drop policy if exists p_cms_public_read on cms_documents;
create policy p_cms_public_read on cms_documents
  for select
  using (status = 'published');

-- Authenticated operators may manage all rows (admin UI is email-gated in app).
drop policy if exists p_cms_auth_read on cms_documents;
create policy p_cms_auth_read on cms_documents
  for select
  to authenticated
  using (true);

drop policy if exists p_cms_auth_write on cms_documents;
create policy p_cms_auth_write on cms_documents
  for all
  to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

grant select on cms_documents to anon, authenticated;
grant insert, update, delete on cms_documents to authenticated;

-- Keep updated_at fresh.
create or replace function public.cms_documents_touch()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  if new.status = 'published' and (old.status is distinct from 'published' or new.published_at is null) then
    new.published_at := coalesce(new.published_at, now());
  end if;
  if new.status is distinct from 'published' then
    -- leave published_at as historical stamp when unpublishing
    null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_cms_documents_touch on cms_documents;
create trigger trg_cms_documents_touch
  before update on cms_documents
  for each row execute function public.cms_documents_touch();

-- ---------------------------------------------------------------------------
-- Seed starter content (idempotent on kind+slug)
-- ---------------------------------------------------------------------------
insert into cms_documents (kind, slug, title, summary, body, status, sort_order, published_at) values
(
  'legal', 'terms',
  'Terms of Service',
  'Rules for using Uniklife',
  E'# Terms of Service\n\nWelcome to Uniklife. By using the platform you agree to these terms.\n\n## Accounts\nYou are responsible for activity under your account and must keep credentials secure.\n\n## Acceptable use\nNo fraud, spam, counterfeit listings, or harassment. We may suspend accounts that violate these rules.\n\n## Marketplace\nListings must be accurate. Payments, GST and fulfilment remain the responsibility of the trading parties unless otherwise stated.\n\n## Changes\nWe may update these terms; continued use means you accept the revised version.\n',
  'published', 0, now()
),
(
  'legal', 'privacy',
  'Privacy Policy',
  'How we handle your data',
  E'# Privacy Policy\n\nWe collect account, business and usage data to operate Uniklife.\n\n## What we collect\nProfile details, business verification data, posts, messages metadata, and product analytics.\n\n## How we use it\nTo provide the product, improve features, prevent abuse, and meet legal obligations.\n\n## Sharing\nWe do not sell personal data. Processors (hosting, payments, analytics) only receive what they need to operate.\n\n## Your rights\nContact support to request export or deletion where applicable under law.\n',
  'published', 1, now()
),
(
  'legal', 'refund',
  'Refund Policy',
  'Subscriptions and marketplace refunds',
  E'# Refund Policy\n\n## Subscriptions\nPaid plans may be refunded within 7 days of first charge if usage is minimal. Contact support with your invoice.\n\n## Marketplace\nProduct refunds follow the seller’s policy and applicable consumer law. Uniklife facilitates discovery; the contract of sale is between buyer and seller unless escrow is enabled.\n',
  'published', 2, now()
),
(
  'page', 'about',
  'About Uniklife',
  'India’s business operating system',
  E'# About Uniklife\n\nUniklife helps MSMEs and growing companies network, trade, learn, and operate in one place.\n\n- Verified business profiles\n- Marketplace & RFQs\n- Communities & events\n- Learning and AI tools\n\nBuilt for India’s business reality — GST, trust, and multi-language reach.\n',
  'published', 0, now()
),
(
  'page', 'pricing-faq',
  'Pricing FAQ',
  'Common questions about plans',
  E'# Pricing FAQ\n\n## Can I change plans anytime?\nYes. Upgrades are immediate; downgrades apply at the next billing cycle.\n\n## Do you offer yearly billing?\nYes — yearly plans include a discount versus monthly.\n\n## Is there a free tier?\nYes. Core networking and discovery remain free with usage limits on premium modules.\n',
  'published', 1, now()
),
(
  'blog', 'welcome-to-unikbiz',
  'Welcome to Uniklife',
  'What you can do in the first week',
  E'# Welcome to Uniklife\n\nComplete your business profile, join one community, list a product or RFQ, and invite your team.\n\nTip: enable feed showcase cards from **Admin → CMS** to spotlight campaigns on the home rail.\n',
  'published', 0, now()
),
(
  'help', 'getting-started',
  'Getting started',
  'Create your profile and first post',
  E'# Getting started\n\n1. Sign in and finish your profile\n2. Add your business details and GST if available\n3. Post an update or requirement on Home\n4. Explore Marketplace and Communities\n',
  'published', 0, now()
),
(
  'help', 'verify-business',
  'Verify your business',
  'GST and trust stamps',
  E'# Verify your business\n\nOpen your business profile and submit GST details. Verification improves trust score and unlocks more marketplace confidence signals.\n',
  'published', 1, now()
),
(
  'banner', 'home-welcome',
  'Build. Trade. Grow.',
  'Complete your business profile to unlock verified discovery.',
  '',
  'published', 0, now()
),
(
  'email', 'welcome',
  'Welcome email',
  'Sent after signup',
  E'Subject: Welcome to Uniklife\n\nHi {{name}},\n\nYour account is ready. Complete your business profile to get discovered by buyers.\n\n— Team Uniklife\n',
  'published', 0, now()
),
(
  'email', 'password-reset',
  'Password reset',
  'Auth recovery template',
  E'Subject: Reset your Uniklife password\n\nHi {{name}},\n\nUse this link to set a new password: {{reset_url}}\nIf you did not request this, you can ignore this email.\n',
  'draft', 1, null
)
on conflict (kind, slug) do nothing;

-- Banner fields for the welcome banner
update cms_documents
set href = '/profile',
    cta_label = 'Complete profile',
    meta = jsonb_build_object('placement', 'home', 'tone', 'brand')
where kind = 'banner' and slug = 'home-welcome' and (href is null or href = '');
