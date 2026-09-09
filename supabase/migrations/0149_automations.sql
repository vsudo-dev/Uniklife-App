-- ===========================================================================
-- 0149 — Automations: the workflows that sit on the event bus
--
-- 0077 built three quarters of an automation platform and stopped: there is a
-- `domain_events` bus with topics and payloads, `connectors` for n8n and email
-- marketing, and signed `webhook_endpoints` with a delivery log. What has never
-- existed is the WORKFLOW — the "when this happens, check that, then do this"
-- that turns an event into an action. Today the only way to express one is to
-- point a webhook at n8n and build it there, which means the rules that run
-- this business live outside it.
--
-- An automation is a small directed graph: one trigger, any number of
-- conditions and actions. The graph is stored as JSONB rather than in
-- normalised node/edge tables on purpose — it is always read whole, always
-- written whole, and is never queried across. Splitting it into rows would buy
-- a join and cost the ability to save a canvas atomically.
-- ===========================================================================

create table if not exists public.automations (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  description   text,

  -- Off until someone deliberately turns it on. A workflow that starts firing
  -- the moment it is saved gives you no chance to look at it first.
  enabled       boolean not null default false,

  -- The domain_events topic that starts this workflow, e.g. 'rfq.created'.
  -- Denormalised out of the graph so the executor can find candidate
  -- automations for an event with an index instead of by parsing every graph.
  trigger_topic text not null,

  /*
    { nodes: [{ id, type: 'trigger'|'condition'|'action', x, y, config }],
      edges: [{ from, to, branch: 'true'|'false'|null }] }

    `branch` is what makes a condition a fork rather than a gate: the edge
    leaving a condition says which outcome it belongs to.
  */
  graph         jsonb not null default '{"nodes":[],"edges":[]}'::jsonb,

  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

/*
  Every run, kept.

  An automation you cannot inspect after the fact is one nobody trusts enough
  to enable. `steps` records what each node decided, which is the difference
  between "it did not fire" and "it fired and the condition was false".
*/
create table if not exists public.automation_runs (
  id            uuid primary key default gen_random_uuid(),
  automation_id uuid not null references public.automations(id) on delete cascade,
  event_id      uuid references public.domain_events(id) on delete set null,
  status        text not null default 'running'
    check (status in ('running', 'success', 'failed', 'skipped')),
  steps         jsonb not null default '[]'::jsonb,
  error         text,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz
);

-- The executor's hot path: given a topic, which enabled automations run?
create index if not exists automations_topic_enabled_idx
  on public.automations (trigger_topic) where enabled;

-- The admin's hot path: this automation's recent runs, newest first.
create index if not exists automation_runs_automation_idx
  on public.automation_runs (automation_id, started_at desc);

/*
  Staff-only, both tables.

  RLS on with no policy at all means only the service role reaches these — the
  executor and the admin console, which already runs through admin-ops. An
  automation can send mail and call webhooks on the platform's behalf, so the
  table that defines them is not something any authenticated session should be
  able to read, let alone write.
*/
alter table public.automations enable row level security;
alter table public.automation_runs enable row level security;

comment on table public.automations is
  'Event-driven workflows: one trigger topic, a graph of conditions and actions. Disabled until switched on.';
comment on column public.automations.graph is
  'Canvas graph: nodes[] and edges[]. Read and written whole; never queried across.';
