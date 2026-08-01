-- ============================================================================
--  0128_retention_tiers.sql
--  Drop the noise to 15 days; keep the evidence at 90.
--
--  The instruction was "if there is no use from them, delete after 15 days".
--  Agreed for most of these — but "no use" is not a property of the word
--  "log", it depends on what the row is evidence OF, so the tables are split
--  rather than moved wholesale.
--
--  15 DAYS — telemetry and delivery receipts. Nothing downstream reads these
--  after the fact: the counters they feed are already denormalised onto the
--  entity rows, and a fortnight is more than enough to debug a bad week.
--
--  90 DAYS — kept deliberately, because each one is the only record of
--  something that can be disputed:
--
--    audit_logs             Who changed what, as an admin. At 15 days you
--                           cannot investigate a complaint that arrives three
--                           weeks late, which is when complaints arrive.
--    subscription_audit_logs Plan and billing changes. Money disputes are
--                           slow. Losing this costs refund arguments.
--    ai_usage_events        Feeds the admin AI Usage report, which is
--                           explicitly meant to survive a member deleting
--                           their own chat history.
--
--  If you want those three at 15 days too, it is one UPDATE against
--  ops.retention_policy — no migration and no deploy. That is the whole point
--  of the policy being a row.
-- ============================================================================

update ops.retention_policy
   set retention_days = 15,
       rationale = rationale || ' — 15d: telemetry with no downstream reader.',
       updated_at = now()
 where schema_name = 'public'
   and table_name in (
     'domain_events',            -- already consumed by the bus
     'content_views',            -- view counts live on the entity row
     'lesson_views',             -- progress lives on lesson_progress
     'comm_logs',                -- delivery receipts
     'api_request_logs',         -- request tracing
     'platform_staff_sessions',  -- staff session history
     'notifications'             -- delivered, and read or never will be
   );

-- ============================================================================
--  Result, for the record:
--
--     15 days  domain_events, content_views, lesson_views, comm_logs,
--              api_request_logs, platform_staff_sessions, notifications
--     90 days  audit_logs, subscription_audit_logs, ai_usage_events
--    180 days  ops.retention_run (the sweeper's own trail)
--      7 days  cron.job_run_details, auth_otp_challenges, media_gc_queue
-- ============================================================================
