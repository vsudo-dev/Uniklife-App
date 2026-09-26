-- 0247_email_design_theme_navy_gold.sql
--
-- Recolour `comm_templates.design -> theme`, which 0243 missed.
--
-- WHAT 0243 GOT WRONG
--   It rewrote `body_html` only, after checking `meta` for stored design
--   blocks, finding it empty, and concluding the HTML was the single source of
--   truth. The design is in a column called `design`, not in `meta`.
--
--   So the sent HTML was navy while the Email Studio still showed, and still
--   edited, the old cornflower blue. Worse, the Studio re-renders `body_html`
--   from `design` on save — so the first person to open any template and press
--   save would have silently reverted 0243 for that template, one at a time,
--   with nothing to point at as the cause.
--
--   0243 was not wrong so much as incomplete: the HTML still has to be
--   rewritten, because it is what sends. This migration makes the design agree
--   with it, so a save reproduces the same colours rather than undoing them.
--
-- THE NEW `gold` KEY
--   `EmailTheme` gained a `gold` field. Designs saved before this migration do
--   not have it, and a missing value renders as the literal string
--   "undefined" inside a style attribute. The renderer now falls back, but the
--   data is fixed here too — a default that is never exercised is a better
--   default than one that is load-bearing.

begin;

update public.comm_templates
set
  design = jsonb_set(
             jsonb_set(
               jsonb_set(
                 design,
                 '{theme,brand}', '"#14406e"'::jsonb, true
               ),
               '{theme,bg}', '"#f5f3ee"'::jsonb, true
             ),
             '{theme,gold}', '"#8a6a1f"'::jsonb, true
           ),
  updated_at = now()
where design is not null
  and design ? 'theme';

commit;
