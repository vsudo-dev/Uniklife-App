-- Put `surface.products` back in the registry.
--
-- 0202 pruned it as unused: nothing in `src/` reads it by that string. That was
-- wrong. It is read through the `FEATURE.surfaceProducts` constant by
-- `surfacesOf()` on both web and mobile, and it is the parent gate for
-- `product.create` — turn Products off and catalogue posting goes with it.
--
-- Removing it did not merely lose a switch, it inverted one. `sectionOn()`
-- deliberately treats an ABSENT key as ON, so that a failed resolve cannot take
-- a whole section off the app. With no registry row the key is absent for
-- everyone, forever: Products would have been permanently visible and staff
-- would have had no way to pull it.
--
-- 0202 has been corrected in place for anyone building a database from scratch;
-- this migration is what repairs one that already ran it.

begin;

insert into public.platform_features
select * from public.platform_features_retired
 where feature_key = 'surface.products'
on conflict (feature_key) do nothing;

delete from public.platform_features_retired where feature_key = 'surface.products';

-- A section is on for every level; the global kill-switch is the only control
-- that means anything for it.
insert into public.level_entitlements (level_key, feature_key, enabled, limit_value, limit_unit)
select lvl, 'surface.products', true, null, null
  from unnest(array['boss','ubm','msgb','sip','vkm']) lvl
on conflict (level_key, feature_key) do nothing;

commit;
