-- ---------------------------------------------------------------------------
-- 0137 — kie.ai as a generation provider
--
-- kie.ai resells image/video models behind one Bearer key. It is NOT an
-- OpenAI-compatible chat API: `/chat/completions` answers "this feature is
-- currently not supported", and every text model id (gpt-4o, gpt-5, claude, and
-- the gpt-5.6-luna from its pricing table) is rejected as unsupported. What it
-- does offer is a job queue — POST /jobs/createTask, then poll
-- /jobs/recordInfo until a result URL appears — which the ai-gateway now speaks
-- via its `kie` vendor adapter.
--
-- The model ids seeded below are the ones the live API actually accepted when
-- probed, not a copy of a marketing page. Rows land disabled: an admin adds the
-- key (or the KIE_API_KEY function secret) and enables what they want from
-- Admin → AI.
-- ---------------------------------------------------------------------------

-- `kind` predates any generation provider, so it had no value for video. Widen
-- it rather than filing Sora under 'other', which would make the catalogue lie
-- about what the model produces.
-- Dropped by lookup rather than by guessed name: the original was declared
-- inline on the column, so its name is whatever Postgres generated. Finding it
-- means this cannot half-apply and leave the old constraint rejecting 'video'.
do $$
declare c text;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace ns on ns.oid = rel.relnamespace
    where ns.nspname = 'public'
      and rel.relname = 'ai_services'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%kind%'
  loop
    execute format('alter table public.ai_services drop constraint %I', c);
  end loop;
end $$;

alter table public.ai_services add constraint ai_services_kind_check
  check (kind in ('chat', 'completion', 'embedding', 'image', 'audio', 'video', 'other'));

insert into ai_services (key, name, vendor, kind, category, base_url, docs_url, model, enabled, is_default, sort_order, notes) values
  ('kie-nano-banana', 'kie.ai — Nano Banana (image)', 'kie', 'image', 'commercial',
   'https://api.kie.ai/api/v1', 'https://docs.kie.ai/', 'google/nano-banana',
   false, false, 200, 'Text-to-image. Billed in kie.ai credits per generation, not tokens.'),
  ('kie-nano-banana-edit', 'kie.ai — Nano Banana Edit (image)', 'kie', 'image', 'commercial',
   'https://api.kie.ai/api/v1', 'https://docs.kie.ai/', 'google/nano-banana-edit',
   false, false, 210, 'Image editing variant. Same credit billing as Nano Banana.'),
  ('kie-sora-2-t2v', 'kie.ai — Sora 2 (video)', 'kie', 'video', 'commercial',
   'https://api.kie.ai/api/v1', 'https://docs.kie.ai/', 'sora-2-text-to-video',
   false, false, 220, 'Recognised by kie.ai but upstream currently reports it paused.')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Guard: a generation provider must never become the platform chat default.
--
-- `ai_services` allows exactly one default row and the whole chat stack — Unik
-- AI, personas, RFQ insights, the mobile assistant — reads it. Pointing that at
-- a job-queue provider would leave every one of them with nothing to stream
-- back, and the failure would look like "AI is down" rather than a bad setting.
-- The admin UI already steers around it; this is the backstop that makes the
-- mistake impossible from any client, including raw SQL.
-- ---------------------------------------------------------------------------

create or replace function public.ai_services_block_media_default()
returns trigger language plpgsql as $$
begin
  if new.is_default and new.kind not in ('chat', 'completion') then
    raise exception
      'ai_services: % (%) generates % and cannot be the chat default',
      new.name, new.vendor, new.kind
      using hint = 'Set a chat service as default; enable this one alongside it.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_ai_services_block_media_default on public.ai_services;
create trigger trg_ai_services_block_media_default
  before insert or update on public.ai_services
  for each row execute function public.ai_services_block_media_default();
