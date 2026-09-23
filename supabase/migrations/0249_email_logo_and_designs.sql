-- 0249_email_logo_and_designs.sql
--
-- Three fixes, all of the same shape: something was corrected in one place and
-- not in the other place that also holds it.
--
-- 1. THE BROKEN LOGO IN THE STUDIO PREVIEW
--    `comm_variables.example` for `logo_url` was
--    `https://app.uniklife.com/logo.png`, which is a 404 — that file has never
--    existed. 0242 rewrote the host in that value and left the path, so it went
--    from one broken URL to another.
--
--    Sent mail was never affected: `baseVars()` supplies a real `logo_url` at
--    send time and the preview does not use it. So this was only ever a broken
--    image in the editor — but it is the image an admin looks at while judging
--    whether a template is right, which makes it worth more than its blast
--    radius suggests.
--
-- 2. `email.staff_invite`'s DESIGN STILL HELD THE OLD COPY
--    0245 rewrote `subject`, `body_text` and `body_html` but not `design`.
--    The Studio renders and edits from `design`, so the preview showed the new
--    subject above the old body — and a save would have re-rendered
--    `body_html` from those stale blocks and undone 0245 for that template.
--    Same trap as 0243/0247.
--
-- 3. `email.welcome_credentials` HAD NO DESIGN AT ALL
--    It was created in 0244 as hand-written HTML. With no `design`, the Studio
--    has nothing to show or edit, and anyone who opened it and saved would have
--    written an empty body over it.
--
--    The blocks below are a faithful reduction of that HTML, not a redesign:
--    the credentials sit in a `gold` callout because that is what the hand
--    written version did with its gold-edged card.

begin;

-- 1. A sample that resolves -------------------------------------------------

update public.comm_variables
set example = 'https://app.uniklife.com/brand/uniklife-wordmark-light.png'
where token = 'logo_url';

-- 2. staff_invite: design catches up with the HTML --------------------------

update public.comm_templates
set design = jsonb_set(
      design,
      '{blocks}',
      '[
        {"id":"si-h1","type":"heading","text":"You have been added to the {{app_name}} admin","level":1,"align":"left"},
        {"id":"si-t1","type":"text","text":"You have been given **{{role_name}}** access to the {{app_name}} admin."},
        {"id":"si-c1","type":"panel","tone":"gold","text":"Sign in with **{{user_email}}** — access is tied to that address, and signing in with a different one will not find this invitation."},
        {"id":"si-b1","type":"button","text":"Open the admin","url":"{{invite_url}}","variant":"solid"},
        {"id":"si-t2","type":"text","text":"Not expecting this? Tell us at {{support_email}} and do not sign in — admin access carries real permissions over member data."}
      ]'::jsonb,
      true
    ),
    updated_at = now()
where key = 'email.staff_invite'
  and design is not null;

-- 3. welcome_credentials: give the Studio something to edit ------------------

update public.comm_templates
set design = jsonb_build_object(
      'version', 1,
      'theme', jsonb_build_object(
        'brand', '#14406e',
        'gold',  '#8a6a1f',
        'bg',    '#f5f3ee',
        'card',  '#ffffff',
        'ink',   '#151a23',
        'muted', '#6b7280',
        'font',  '-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif',
        'width', 600,
        'radius', 20,
        'buttonRadius', 12,
        'logoUrl', '{{logo_url}}',
        'logoWidth', 116,
        'showLogo', true,
        'showFooter', true,
        'footerNote', 'You are receiving this because an account was created for you on {{app_name}}.',
        'address', '{{app_name}} · India',
        'showUnsubscribe', false
      ),
      'blocks', '[
        {"id":"wc-h1","type":"heading","text":"Welcome to {{app_name}}, {{user_first_name}}","level":1,"align":"left"},
        {"id":"wc-t1","type":"text","text":"An account has been created for you. Here is everything you need to sign in."},
        {"id":"wc-c1","type":"panel","tone":"gold","text":"Username: **{{user_username}}**  \nEmail: **{{user_email}}**  \nTemporary password: **{{temp_password}}**"},
        {"id":"wc-b1","type":"button","text":"Sign in to {{app_name}}","url":"{{login_url}}","variant":"solid"},
        {"id":"wc-t2","type":"text","text":"This password is temporary. You will be asked to choose your own the first time you sign in, and this one stops working straight away."},
        {"id":"wc-t3","type":"text","text":"If you did not expect this email, please tell us at {{support_email}} and do not sign in."}
      ]'::jsonb
    ),
    updated_at = now()
where key = 'email.welcome_credentials';

commit;
