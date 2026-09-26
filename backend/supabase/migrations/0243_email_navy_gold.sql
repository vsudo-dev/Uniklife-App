-- 0243_email_navy_gold.sql
--
-- Recolour the stored email HTML from the old cornflower-blue palette to the
-- site's navy-and-gold (`--brand: #14406e`, `--gold: #8a6a1f` in globals.css).
--
-- WHY THE HTML AND NOT JUST THE THEME
--   `comm_templates.meta` holds no design blocks — every row's `body_html` is
--   fully rendered, inline-styled HTML. Changing DEFAULT_THEME in
--   `src/lib/email-design.ts` only affects templates rendered from now on, so
--   the thirteen live email templates have to be rewritten here or they keep
--   sending the old blue.
--
-- WHY EXPLICIT PAIRS AND NOT A HUE ROTATE
--   Each mapping is chosen for its role, not computed. The blue-greys are not
--   all the same grey: #f7f8fb is the footer, #eceff5 its hairline, #dde3ee the
--   OTP panel border. Mapping them mechanically would flatten the hierarchy.
--
-- CONTRAST
--   Gold is used only as an edge, a rule, or panel ink — never as body text on
--   white and never as a large fill. #8a6a1f is the light-theme gold precisely
--   because the brighter #d9be86 is the dark-theme one and fails on a white
--   card, and mail clients honour prefers-color-scheme inconsistently.
--
-- Plain `replace` throughout, so re-running is a no-op.

begin;

update public.comm_templates
set
  body_html = replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(
    body_html,
    -- Primary brand: cornflower -> navy. Buttons, links, bullets.
    '#3159c8', '#14406e'),
    -- Page background: cool grey -> warm parchment, so gold reads as intended.
    '#f3f5fa', '#f5f3ee'),
    -- Footer band and its hairline, warmed to match.
    '#f7f8fb', '#faf8f3'),
    '#eceff5', '#ece7dc'),
    -- The OTP code panel: neutral box -> warm card with a gold edge.
    '#f4f6fb', '#fbf8f1'),
    '#dde3ee', '#8a6a1f'),
    -- "brand" tone panel.
    '#eef2fd', '#eef3f9'),
    '#c9d6f8', '#c3d4e6'),
    '#22377c', '#14406e'),
    -- Secondary button border.
    '#d3dbe8', '#8a6a1f'),
    -- The warning tone already sat in gold territory; align it exactly.
    '#fffaeb', '#fbf6ea'),
    '#fde9b5', '#e6d4a8'),
  updated_at = now()
where channel = 'email'
  and body_html <> ''
  and (
    body_html like '%#3159c8%' or body_html like '%#f3f5fa%' or body_html like '%#f7f8fb%'
    or body_html like '%#eceff5%' or body_html like '%#f4f6fb%' or body_html like '%#dde3ee%'
    or body_html like '%#eef2fd%' or body_html like '%#c9d6f8%' or body_html like '%#22377c%'
    or body_html like '%#d3dbe8%' or body_html like '%#fffaeb%' or body_html like '%#fde9b5%'
  );

-- The warning-tone ink, handled separately: it is also the ink used by the
-- gold panel, and #8a5a08 is close enough to the brand gold that leaving it
-- would read as a second, slightly-off gold.
update public.comm_templates
set body_html = replace(body_html, '#8a5a08', '#6f5416'),
    updated_at = now()
where channel = 'email' and body_html like '%#8a5a08%';

commit;
