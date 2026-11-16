-- ===========================================================================
-- 0146 — Post a Requirement: the four-form model
--
-- The screen asks two questions (I need / I offer, then Product / Service) and
-- shows one of four forms. Two of those already have a home:
--
--   Form 3 (offer Product) and Form 4 (offer Service) are LISTINGS, and 0055
--   already gave products.kind = product|service along with pricing_model,
--   delivery_mode and service_area. Only the working-days filter is new.
--
--   Form 1 (need Product) and Form 2 (need Service) are RFQs, and rfqs has
--   carried only title/category/city/budget/quantity since 0001. Everything the
--   service half of the screen asks — how often, when, where — has nowhere to
--   land today.
--
-- So this migration widens rfqs to match what products already supports, reusing
-- 0055's vocabulary verbatim rather than inventing a second set of words for the
-- same ideas.
-- ===========================================================================

alter table public.rfqs
  -- Which of the two "I need" forms produced this row. Existing rows are all
  -- product requirements: the form could not express anything else.
  add column if not exists kind text not null default 'product'
    check (kind in ('product', 'service')),

  -- "ఎప్పుడు కావాలి?" / When do you need it. Free-choice rather than a date:
  -- a buyer asking for a CA next month does not have a date in mind, and forcing
  -- a picker on them is the kind of friction this redesign exists to remove.
  add column if not exists needed_when text
    check (needed_when is null
           or needed_when in ('now', 'this_week', 'this_month', 'flexible')),

  -- "ఎన్నిసార్లు?" / How often — service requirements only. A salon needing
  -- monthly accounting is a different ask from a one-off audit, and quantity
  -- cannot express it.
  add column if not exists frequency text
    check (frequency is null
           or frequency in ('once', 'weekly', 'monthly', 'yearly')),

  -- "ఎక్కడ?" / Where the work happens. Same three values as products.delivery_mode
  -- (0055) so a requirement and a listing can be matched on one vocabulary:
  --   onsite = at my shop, hybrid = the provider travels to me, remote = online.
  add column if not exists delivery_mode text
    check (delivery_mode is null
           or delivery_mode in ('onsite', 'remote', 'hybrid')),

  -- "ఎక్కడికి డెలివరీ?" / Deliver-to address, product requirements only.
  add column if not exists deliver_to text;

-- Form 4 asks which days a provider works. Days, not timings: a weekday set is
-- something search can filter on, whereas opening hours are a conversation the
-- chat already handles. Stored as an int array of ISO weekdays (1=Mon…7=Sun) so
-- "open on Sunday" is an index-friendly containment test.
alter table public.products
  add column if not exists work_days smallint[] not null default '{}'::smallint[];

-- The routing question. 0032 added businesses.business_type as free text, and it
-- is written today only by the admin console and the CSV importer — signup has
-- never asked it, so it is empty for essentially every real member. The screen
-- therefore cannot read it to skip a question yet.
--
-- This column is the answer the member gives the first time they post, so the
-- question is asked once and never again. It is deliberately NOT business_type:
-- that field holds free text like "Manufacturer" or "Distributor" from imports,
-- and constraining it would reject rows that already exist.
alter table public.businesses
  add column if not exists trade_kind text
    check (trade_kind is null or trade_kind in ('product', 'service'));

comment on column public.businesses.trade_kind is
  'Product or service business. Captured on first use of Post a Requirement, not at signup; null means not yet asked.';

-- Browsing "service requirements near me" is the query this screen creates, and
-- it is the one the old shape could not serve at all.
create index if not exists rfqs_kind_status_created_idx
  on public.rfqs (kind, status, created_at desc);

create index if not exists products_kind_work_days_idx
  on public.products using gin (work_days)
  where kind = 'service';
