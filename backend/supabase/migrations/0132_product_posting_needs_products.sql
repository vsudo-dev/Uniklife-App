-- ============================================================================
-- 0132 — Product posting requires the Products section.
--
-- 0131 introduced `surface.products` and `product.create` as independent flags,
-- which allows a combination that makes no sense: the Products section switched
-- off while posting stays on. A member would fill in a listing that lands
-- nowhere anyone can reach — no marketplace tab, no product page, no search hit
-- — and neither they nor the staff who hid the section would ever see it again.
-- Inventory that exists and cannot be viewed is worse than no inventory.
--
-- The fix is a parent-child rule rather than a cascade write: `product.create`
-- keeps whatever value staff gave it, and simply has no effect while its
-- section is hidden. Switching Products back on restores posting to exactly the
-- setting it already had, which a cascading UPDATE would have destroyed.
--
-- The clients apply the same rule in `surfacesOf()` (src/lib/surfaces.ts and
-- mobile/lib/surfaces.ts), so the button and the table agree.
-- ============================================================================

create or replace function public.product_posting_enabled(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
           (public.resolve_user_access(p_user_id) #>> '{entitlements,product.create,enabled}')::boolean,
           false
         )
     and coalesce(
           -- Absent reads as ON for a section, matching the clients: a resolve
           -- that returned nothing must not look like "the section is hidden".
           (public.resolve_user_access(p_user_id) #>> '{entitlements,surface.products,enabled}')::boolean,
           true
         );
$$;
