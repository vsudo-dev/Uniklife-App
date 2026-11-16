-- ===========================================================================
-- 0153 — The business catalogue: a shopfront, not a marketplace
--
-- The marketplace went in 0151, and with it `products` — which carried price,
-- MOQ, delivery mode, quoting, RFQ links and enquiries. What a business needs
-- back is far smaller: a way to show what they sell, the way a WhatsApp
-- Business catalogue does. A name and some photographs. Nothing to quote,
-- nothing to enquire on, no contact buttons.
--
-- This is deliberately NOT a restore of `products`. Reviving that table would
-- bring back the whole trading vocabulary for the sake of two columns, and the
-- next person reading it would reasonably assume the marketplace was returning.
-- A new, small pair of tables says what this actually is.
--
-- Shape: category -> item -> images.
--   at most 10 items in a category
--   at most 4 images on an item
-- Both caps are enforced in the database, because a limit that exists only in
-- the UI is not a limit.
-- ===========================================================================

create table if not exists public.catalogue_categories (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null,
  position    int  not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists public.catalogue_items (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  -- A loose item is allowed: a shop with six products and no sections should
  -- not have to invent a category before it can add the first one.
  category_id uuid references public.catalogue_categories(id) on delete set null,
  name        text not null,
  -- Image URLs on the item rather than in a media table.
  --
  -- product_media existed because a marketplace product had ordering, labels,
  -- video and specs hanging off it. A catalogue item has up to four photographs
  -- and nothing else, and they are always read and written together with the
  -- item — a join would buy nothing.
  images      text[] not null default '{}'::text[],
  position    int  not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint catalogue_items_max_images check (cardinality(images) <= 4)
);

create index if not exists catalogue_categories_business_idx
  on public.catalogue_categories (business_id, position);
create index if not exists catalogue_items_business_idx
  on public.catalogue_items (business_id, position);
create index if not exists catalogue_items_category_idx
  on public.catalogue_items (category_id, position) where category_id is not null;

-- Ten items to a category, enforced here.
--
-- A CHECK constraint cannot count sibling rows, so a trigger is the only place
-- this rule can actually live. Left to the client it would be advisory, and the
-- first caller that forgot it would silently break the shape.
create or replace function public.catalogue_items_cap()
returns trigger
language plpgsql
as $fn$
declare n int;
begin
  if new.category_id is null then
    return new;
  end if;
  select count(*) into n
    from public.catalogue_items
   where category_id = new.category_id
     and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);
  if n >= 10 then
    raise exception 'A category can hold at most 10 items';
  end if;
  return new;
end
$fn$;

drop trigger if exists catalogue_items_cap_trg on public.catalogue_items;
create trigger catalogue_items_cap_trg
  before insert or update of category_id on public.catalogue_items
  for each row execute function public.catalogue_items_cap();

-- ---- RLS ------------------------------------------------------------------
-- A catalogue is a shopfront: anyone may read it, only the business's own
-- owner may change it. `businesses.owner_id` is the authority, matching how
-- every other business-owned table decides this.
-- ---------------------------------------------------------------------------

alter table public.catalogue_categories enable row level security;
alter table public.catalogue_items      enable row level security;

drop policy if exists catalogue_categories_read on public.catalogue_categories;
create policy catalogue_categories_read on public.catalogue_categories
  for select using (true);

drop policy if exists catalogue_items_read on public.catalogue_items;
create policy catalogue_items_read on public.catalogue_items
  for select using (true);

drop policy if exists catalogue_categories_write on public.catalogue_categories;
create policy catalogue_categories_write on public.catalogue_categories
  for all to authenticated
  using (exists (select 1 from public.businesses b
                  where b.id = business_id and b.owner_id = auth.uid()))
  with check (exists (select 1 from public.businesses b
                       where b.id = business_id and b.owner_id = auth.uid()));

drop policy if exists catalogue_items_write on public.catalogue_items;
create policy catalogue_items_write on public.catalogue_items
  for all to authenticated
  using (exists (select 1 from public.businesses b
                  where b.id = business_id and b.owner_id = auth.uid()))
  with check (exists (select 1 from public.businesses b
                       where b.id = business_id and b.owner_id = auth.uid()));

grant select on public.catalogue_categories, public.catalogue_items to anon, authenticated;
grant insert, update, delete on public.catalogue_categories, public.catalogue_items to authenticated;

comment on table public.catalogue_items is
  'Shopfront items: a name and up to 4 images. No price and no quoting — the marketplace was removed in 0151.';
