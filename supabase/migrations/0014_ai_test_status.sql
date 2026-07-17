-- ============================================================================
--  0014_ai_test_status.sql — last connection-test result on ai_services
-- ============================================================================

alter table ai_services
  add column if not exists last_test_status text
    check (last_test_status is null or last_test_status in ('passed', 'failed')),
  add column if not exists last_test_at timestamptz,
  add column if not exists last_test_error text,
  add column if not exists last_test_latency_ms int,
  add column if not exists last_test_step text;
