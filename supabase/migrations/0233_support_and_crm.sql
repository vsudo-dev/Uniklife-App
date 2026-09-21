-- ============================================================================
--  0233 — Support and CRM become real
--
--  Both have been in the admin nav since the console was built, and neither has
--  ever had a table behind it:
--
--    Support  `TICKETS: Ticket[] = []` in components/admin/data.ts, so the
--             table rendered its empty state permanently. The four KPIs were
--             the literal strings "0" and "—", and "Live chat" called
--             toast("Opening live chat queue…") and opened nothing.
--
--    CRM      Four pipeline columns mapping over `[]`, KPIs hardcoded to "0"
--             with "+8%" and "+2%" trend arrows beside them — fabricated
--             movement on numbers that were never measured.
--
--  This is the same shape as the bug already recorded against Audit Logs
--  (`AUDIT_LOG = []` with an Export that toasted success and wrote no file) and
--  against the old bulk import ("Import" that pushed rows into React state and
--  saved nothing). The permission registry already carries the full `support.*`
--  and `crm.*` key sets, so the intent was always there — only the storage was
--  missing.
--
--  WHAT IS DELIBERATELY NOT HERE
--
--  No SLA automation, no macros, no knowledge base, no email ingestion. Those
--  are separate products and inventing half of each would repeat the mistake
--  this migration exists to undo. What is here is the part that has to exist
--  first: a ticket somebody can raise, see, assign, reply to and close, and a
--  lead somebody can record and move along a pipeline — all of it durable, and
--  all of it counted honestly.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
--  Support
-- ---------------------------------------------------------------------------

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  -- Short human reference, for quoting in a reply or over the phone. Generated
  -- from a sequence rather than a random string so it stays short and ordered.
  ref text unique not null,
  subject text not null check (length(btrim(subject)) between 1 and 200),
  -- Who asked. `requester_id` is null for someone not signed in, which is why
  -- the email is stored alongside rather than derived from the profile.
  requester_id uuid references public.profiles(id) on delete set null,
  requester_email text,
  priority text not null default 'medium'
    check (priority in ('low', 'medium', 'high', 'urgent')),
  status text not null default 'open'
    check (status in ('open', 'pending', 'resolved', 'closed')),
  assigned_to uuid references public.profiles(id) on delete set null,
  -- Measured, not promised: null until it actually happens. A first reply that
  -- never came must read as unknown, not as zero.
  first_reply_at timestamptz,
  resolved_at timestamptz,
  csat smallint check (csat between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create sequence if not exists public.support_ticket_ref_seq start 1001;

create or replace function public.tg_support_ticket_ref()
returns trigger language plpgsql as $$
begin
  if new.ref is null or btrim(new.ref) = '' then
    new.ref := 'TKT-' || nextval('public.support_ticket_ref_seq');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_support_ticket_ref on public.support_tickets;
create trigger trg_support_ticket_ref before insert on public.support_tickets
  for each row execute function public.tg_support_ticket_ref();

create table if not exists public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  body text not null check (length(btrim(body)) between 1 and 10000),
  -- An internal note is staff talking to staff on the ticket. The requester
  -- must never see it, which the read policy below enforces.
  internal boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_support_tickets_status on public.support_tickets(status, created_at desc);
create index if not exists idx_support_tickets_requester on public.support_tickets(requester_id);
create index if not exists idx_support_messages_ticket on public.support_ticket_messages(ticket_id, created_at);

-- Stamp the first staff reply, so "avg first reply" is measured rather than
-- guessed. Only a non-internal message from somebody other than the requester
-- counts: an internal note is not a reply to the member.
create or replace function public.tg_support_first_reply()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.support_tickets t
     set first_reply_at = coalesce(t.first_reply_at, new.created_at),
         updated_at = now()
   where t.id = new.ticket_id
     and new.internal = false
     and new.author_id is distinct from t.requester_id;
  return new;
end;
$$;

drop trigger if exists trg_support_first_reply on public.support_ticket_messages;
create trigger trg_support_first_reply after insert on public.support_ticket_messages
  for each row execute function public.tg_support_first_reply();

alter table public.support_tickets enable row level security;
alter table public.support_ticket_messages enable row level security;

-- A member may see and raise their own tickets; staff need the permission.
drop policy if exists p_support_tickets_read on public.support_tickets;
create policy p_support_tickets_read on public.support_tickets for select
  using (
    requester_id = (select auth.uid())
    or (select public.has_platform_permission('support.view'))
  );

drop policy if exists p_support_tickets_insert on public.support_tickets;
create policy p_support_tickets_insert on public.support_tickets for insert
  with check (
    requester_id = (select auth.uid())
    or (select public.has_platform_permission('support.write'))
  );

-- Only staff change a ticket's state. A member editing their own priority to
-- "urgent" is not a support system.
drop policy if exists p_support_tickets_write on public.support_tickets;
create policy p_support_tickets_write on public.support_tickets for update
  using ((select public.has_platform_permission('support.write')))
  with check ((select public.has_platform_permission('support.write')));

drop policy if exists p_support_tickets_delete on public.support_tickets;
create policy p_support_tickets_delete on public.support_tickets for delete
  using ((select public.has_platform_permission('support.delete')));

drop policy if exists p_support_messages_read on public.support_ticket_messages;
create policy p_support_messages_read on public.support_ticket_messages for select
  using (
    (select public.has_platform_permission('support.view'))
    or (
      internal = false
      and exists (
        select 1 from public.support_tickets t
         where t.id = ticket_id and t.requester_id = (select auth.uid())
      )
    )
  );

drop policy if exists p_support_messages_insert on public.support_ticket_messages;
create policy p_support_messages_insert on public.support_ticket_messages for insert
  with check (
    (select public.has_platform_permission('support.write'))
    or (
      -- A member may reply on their own ticket, but may not write an internal note.
      internal = false
      and author_id = (select auth.uid())
      and exists (
        select 1 from public.support_tickets t
         where t.id = ticket_id and t.requester_id = (select auth.uid())
      )
    )
  );

-- ---------------------------------------------------------------------------
--  CRM
-- ---------------------------------------------------------------------------

create table if not exists public.crm_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 160),
  email text,
  phone text,
  company text,
  city text,
  source text,
  stage text not null default 'new'
    check (stage in ('new', 'qualified', 'proposal', 'won', 'lost')),
  owner_id uuid references public.profiles(id) on delete set null,
  -- Paise, like every other money column here, so nothing is stored as a float.
  value_paise bigint not null default 0 check (value_paise >= 0),
  -- Set when a lead becomes a member, so "win rate" can be checked against
  -- something real rather than asserted.
  converted_profile_id uuid references public.profiles(id) on delete set null,
  next_follow_up_at timestamptz,
  last_activity_at timestamptz not null default now(),
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_crm_leads_stage on public.crm_leads(stage, last_activity_at desc);
create index if not exists idx_crm_leads_follow_up on public.crm_leads(next_follow_up_at)
  where next_follow_up_at is not null;

create table if not exists public.crm_lead_activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.crm_leads(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  kind text not null default 'note'
    check (kind in ('note', 'call', 'email', 'meeting', 'stage_change')),
  body text,
  created_at timestamptz not null default now()
);

create index if not exists idx_crm_activities_lead on public.crm_lead_activities(lead_id, created_at desc);

-- Any activity is activity: keep the lead's own timestamp in step so the
-- pipeline can be ordered by what actually moved most recently.
create or replace function public.tg_crm_touch_lead()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.crm_leads
     set last_activity_at = new.created_at, updated_at = now()
   where id = new.lead_id;
  return new;
end;
$$;

drop trigger if exists trg_crm_touch_lead on public.crm_lead_activities;
create trigger trg_crm_touch_lead after insert on public.crm_lead_activities
  for each row execute function public.tg_crm_touch_lead();

alter table public.crm_leads enable row level security;
alter table public.crm_lead_activities enable row level security;

-- A lead is a person who is not a member yet; there is no self-service view of
-- one. Staff permission is the only way in, both directions.
drop policy if exists p_crm_leads_read on public.crm_leads;
create policy p_crm_leads_read on public.crm_leads for select
  using ((select public.has_platform_permission('crm.view')));

drop policy if exists p_crm_leads_write on public.crm_leads;
create policy p_crm_leads_write on public.crm_leads for all
  using ((select public.has_platform_permission('crm.write')))
  with check ((select public.has_platform_permission('crm.write')));

drop policy if exists p_crm_activities_read on public.crm_lead_activities;
create policy p_crm_activities_read on public.crm_lead_activities for select
  using ((select public.has_platform_permission('crm.view')));

drop policy if exists p_crm_activities_write on public.crm_lead_activities;
create policy p_crm_activities_write on public.crm_lead_activities for all
  using ((select public.has_platform_permission('crm.write')))
  with check ((select public.has_platform_permission('crm.write')));

-- ---------------------------------------------------------------------------
--  Grants
--
--  Migration 0212 records that anon and authenticated are granted ALL on every
--  new table in public by default, so a new table is reachable by anyone unless
--  its grants are cut back to match its policies.
-- ---------------------------------------------------------------------------

revoke all on public.support_tickets from anon;
revoke all on public.support_ticket_messages from anon;
revoke all on public.crm_leads from anon, authenticated;
revoke all on public.crm_lead_activities from anon, authenticated;

grant select, insert on public.support_tickets to authenticated;
grant update, delete on public.support_tickets to authenticated;
grant select, insert on public.support_ticket_messages to authenticated;
grant select, insert, update, delete on public.crm_leads to authenticated;
grant select, insert, update, delete on public.crm_lead_activities to authenticated;

comment on table public.support_tickets is
  'Support tickets. Replaces `TICKETS: Ticket[] = []`, which made the Support section render its empty state permanently while the KPIs above it showed hardcoded zeros. See migration 0233.';
comment on table public.crm_leads is
  'CRM pipeline. Replaces four columns mapping over an empty array under KPIs hardcoded to 0 with fabricated "+8%" trend arrows. See migration 0233.';

commit;
