-- ===========================================================================
-- 0151 — Remove the marketplace: products, requirements and suppliers
--
-- DESTRUCTIVE AND IRREVERSIBLE. Requested deliberately, with the row counts
-- known up front: 24 rfqs, 3 quotes, 2 products, 3 product_media,
-- 1 product_enquiry. A JSON export of every one of these tables, plus the 24
-- member posts that linked to them, was taken before this ran.
--
-- WHAT IS KEPT, AND WHY
--
-- The 24 posts themselves stay. They are members' own feed content, and the
-- request was to remove the marketplace, not to delete what people wrote. They
-- lose their attachment columns and render as ordinary text posts — which the
-- post card already handles, because it only draws an RFQ or product card when
-- one is present.
--
-- `post_kind` keeps its 'requirement' member. Removing an enum value means
-- rewriting every row that uses it and every filter that names it, for no gain:
-- those 24 posts legitimately are of that kind, historically.
--
-- ORDER MATTERS
--
-- The FK columns on `posts` are dropped FIRST. Dropping the tables with CASCADE
-- would remove the constraints but leave the columns behind as dead uuid fields
-- pointing at nothing — the kind of leftover that reads as a bug six months on.
-- ===========================================================================

-- 1. Detach posts. rfq_id has been there since 0001; product_id since 0147.
alter table public.posts drop column if exists rfq_id;
alter table public.posts drop column if exists product_id;

-- 2. Drop children before parents. CASCADE is still specified because RLS
--    policies, indexes and any view we have not enumerated hang off these.
drop table if exists public.product_compare  cascade;
drop table if exists public.product_specs    cascade;
drop table if exists public.product_media    cascade;
drop table if exists public.product_enquiries cascade;
drop table if exists public.rfq_reviews      cascade;
drop table if exists public.quotes           cascade;
drop table if exists public.rfqs             cascade;
drop table if exists public.products         cascade;

-- 3. The rfq_status enum existed only for rfqs.
drop type if exists public.rfq_status;
