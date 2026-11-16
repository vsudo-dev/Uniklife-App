-- ============================================================================
--  0064_product_featured.sql
--  Featured products (max 2 per business) — pin to top of business + personal
--  profile product tabs. Services cannot be featured.
-- ============================================================================

alter table public.products
  add column if not exists featured boolean not null default false,
  add column if not exists featured_at timestamptz;

comment on column public.products.featured is
  'When true, product is pinned (max 2 per business) on business & personal profile product views';
comment on column public.products.featured_at is
  'When the product was last featured — used to order among featured items';

-- Fast lookup of featured catalogue for a business
create index if not exists products_business_featured_idx
  on public.products (business_id, featured, featured_at desc nulls last)
  where featured = true and kind = 'product';

-- Enforce max 2 featured products per business (products only)
create or replace function public.enforce_max_featured_products()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  if tg_op = 'UPDATE' and new.featured is not true then
    return new;
  end if;
  if new.featured is not true then
    return new;
  end if;
  -- Services never feature
  if coalesce(new.kind, 'product') <> 'product' then
    new.featured := false;
    new.featured_at := null;
    return new;
  end if;

  select count(*)::int into n
  from public.products p
  where p.business_id = new.business_id
    and p.kind = 'product'
    and p.featured = true
    and (tg_op = 'INSERT' or p.id is distinct from new.id);

  if n >= 2 then
    raise exception 'A business can feature at most 2 products'
      using errcode = 'check_violation';
  end if;

  if new.featured_at is null then
    new.featured_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_max_featured_products on public.products;
create trigger trg_max_featured_products
  before insert or update of featured, kind, business_id
  on public.products
  for each row
  execute function public.enforce_max_featured_products();
