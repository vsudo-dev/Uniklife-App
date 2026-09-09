-- ============================================================================
--  0159_drop_orphaned_marketplace_functions.sql
--
--  Twenty-two functions that survived 0151 and 0155 with nothing left to act on.
--
--  0157 and 0158 repaired the functions that still have a job. These are the
--  other half of the audit: functions whose entire subject matter was deleted.
--  `drop table ... cascade` removes the triggers ON a table and the policies
--  OVER it, but never the functions that name it, so every one of these is
--  still installed, still SECURITY DEFINER, and still raises
--  "relation does not exist" the moment it is called.
--
--  WHY DROP RATHER THAN LEAVE THEM
--
--  Eleven of them are granted to `authenticated`, which means the API still
--  advertises accept_quote, send_quote, update_my_rfq and the rest as callable
--  RPCs. They are not: they are a menu of guaranteed 500s with the shape of a
--  working marketplace. Removing them makes the API describe the platform that
--  actually exists, and makes the next reader of this schema stop wondering
--  whether quoting is coming back.
--
--  0155 INTENDED TO DO PART OF THIS AND MISSED
--
--  Its cleanup section reads:
--
--      drop function if exists public.reviews_business_rating() cascade;
--      drop function if exists public.reviews_course_rollup()   cascade;
--
--  Neither function has ever existed under those names -- they are the TRIGGER
--  names from 0020 and 0069, not the function names. `if exists` made both
--  statements succeed silently, so the two rollups they were meant to remove
--  are still there, still writing to businesses.rating and courses.rating,
--  columns 0155 itself dropped. They are removed here under their real names.
--
--  No CASCADE anywhere below. If something still depends on one of these, this
--  migration should fail and say so rather than quietly take the dependant with
--  it -- which is the exact failure mode that produced this whole clean-up.
-- ============================================================================


/* ---- Quoting and RFQ RPCs ------------------------------------------------
   The full request-for-quote lifecycle: post a requirement, receive quotes,
   revise, accept, decline, review the counterparty. rfqs, quotes and
   rfq_reviews all went in 0151.
--------------------------------------------------------------------------- */

drop function if exists public.send_quote(uuid, text, numeric, text, text, text, uuid, timestamptz);
drop function if exists public.accept_quote(uuid);
drop function if exists public.decline_quote(uuid, text);
drop function if exists public.revise_my_quote(uuid, text, text, numeric, text, text, timestamptz);
drop function if exists public.withdraw_my_quote(uuid);
drop function if exists public.set_rfq_stage(uuid, text);
drop function if exists public.update_my_rfq(uuid, text, text, text, text, text, text, timestamptz);
drop function if exists public.delete_my_rfq(uuid);
drop function if exists public.submit_rfq_review(uuid, int, text);

/* ---- Enquiry RPCs --------------------------------------------------------
   Both wrote a row into product_enquiries and opened a DM about it. 0153 is
   explicit that the catalogue has nothing to enquire on and no contact buttons,
   so there is no shopfront equivalent to re-point these at.
--------------------------------------------------------------------------- */

drop function if exists public.create_product_enquiry(uuid, text, text);
drop function if exists public.create_business_enquiry(uuid, text, text);

/* ---- Trigger functions with no table left to fire on ---------------------
   Each of these was bound to exactly one trigger, on exactly one of the tables
   0151 and 0155 dropped. The triggers went with their tables; only the function
   bodies were left behind.
--------------------------------------------------------------------------- */

drop function if exists public.trg_notify_quote();                -- on quotes
drop function if exists public.trg_notify_quote_status();         -- on quotes
drop function if exists public.enforce_max_featured_products();   -- on products
drop function if exists public.tg_entitle_rfq();                  -- on rfqs
drop function if exists public.tg_entitle_quote();                -- on quotes
drop function if exists public.tg_entitle_product();              -- on products
drop function if exists public.tg_entitle_enquiry();              -- on product_enquiries
drop function if exists public.tg_entitle_review();               -- on reviews

/* ---- The rating rollups 0155 aimed at and missed -------------------------
   Under their real names this time. recompute_course_rating is dropped after
   trg_course_review_rollup because that is the only thing that called it.
--------------------------------------------------------------------------- */

drop function if exists public.refresh_business_rating_from_reviews();
drop function if exists public.trg_course_review_rollup();
drop function if exists public.recompute_course_rating(uuid);
