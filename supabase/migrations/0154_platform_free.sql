-- ===========================================================================
-- 0154 — The platform is free; only courses are paid
--
-- Everything except learning becomes free for everyone: business creation,
-- business profiles, categories, the catalogue, posting, images, the feed,
-- messages, clubs, events. Courses keep their subscription — that is the one
-- place a plan still means something, and `courses.min_plan` still gates it.
--
-- HOW, AND WHY NOT BY DELETING THINGS
--
-- 0108 built enforcement with a global mode — off | warn | hard — read from
-- `system_settings.entitlements` and checked at the top of
-- `consume_entitlement`, before any counting happens:
--
--     if v_mode = 'off' then return ... 'enforcement_off' ...
--
-- So flipping the mode makes every metered write allowed, immediately, on both
-- clients, without touching the eleven triggers that call it.
--
-- The alternative was dropping those triggers and the plan matrix. That would
-- be irreversible, it would take `subscription_usage` and the denial log with
-- it, and it would have to be rebuilt from scratch for NEXUS or for any later
-- change of mind about pricing. The model stays; it just stops biting.
--
-- Courses are unaffected either way: `courses.min_plan` is checked by the LMS
-- itself (planMeetsCourse), not by consume_entitlement, so a paid course stays
-- paid while everything around it is free.
-- ===========================================================================

insert into public.system_settings (key, value)
values (
  'entitlements',
  jsonb_build_object(
    'mode', 'off',
    'note', 'Platform is free (0154). Courses remain plan-gated via courses.min_plan.'
  )
)
on conflict (key) do update
  set value = public.system_settings.value
            || jsonb_build_object(
                 'mode', 'off',
                 'note', 'Platform is free (0154). Courses remain plan-gated via courses.min_plan.'
               );

comment on function public.entitlement_mode() is
  'off | warn | hard. Held at off since 0154: the platform is free and only courses are paid.';
