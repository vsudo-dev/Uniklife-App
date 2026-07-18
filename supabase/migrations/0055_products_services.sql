-- 0055_products_services.sql
-- ===========================================================================
-- Separate SERVICES from PRODUCTS.
--
-- They're different commercial objects: a product is priced per unit with an
-- MOQ and ships; a service is priced by engagement model (fixed / hourly /
-- retainer), has a turnaround and a delivery mode, and lists deliverables.
--
-- Implemented as a `kind` discriminator on products rather than a second table,
-- because product_media, product_specs and product_enquiries all FK to
-- products, and marketplace / catalogue / search already query it. A parallel
-- services table would fork every one of those.
-- ===========================================================================

alter table public.products
  add column if not exists kind text not null default 'product'
    check (kind in ('product', 'service')),
  -- Service-specific (null on products)
  add column if not exists pricing_model text
    check (pricing_model is null or pricing_model in ('fixed','hourly','daily','monthly','custom')),
  add column if not exists duration text,          -- turnaround, e.g. "2–3 weeks"
  add column if not exists delivery_mode text
    check (delivery_mode is null or delivery_mode in ('onsite','remote','hybrid')),
  add column if not exists service_area text,      -- e.g. "Hyderabad + 100km", "Pan-India"
  add column if not exists deliverables jsonb not null default '[]'::jsonb,
  add column if not exists active boolean not null default true;

-- Everything that existed before this split is a product.
update public.products set kind = 'product' where kind is null;

create index if not exists products_business_kind_idx
  on public.products (business_id, kind, created_at desc);

comment on column public.products.kind is
  'product = physical good (unit/MOQ/shipping); service = engagement (pricing_model/duration/delivery_mode/deliverables)';
