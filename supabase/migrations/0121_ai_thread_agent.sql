-- ============================================================================
--  0121_ai_thread_agent.sql
--  Remember which agent a conversation was with.
--
--  Personas are per-conversation, not per-message: Venu Kalyan answers in his
--  own voice for every turn of a chat. That works while the chat is open —
--  the screen holds the agent in state — and breaks the moment someone
--  reopens the thread from history a day later. Without this column the
--  conversation loads with all his replies visible and the next answer comes
--  back from the house assistant, in a completely different voice, which reads
--  as a bug and is one.
--
--  Nullable on purpose: every existing thread, and every future one that is
--  simply Unik AI, leaves it null.
-- ============================================================================

alter table public.ai_threads
  add column if not exists agent text
    references public.ai_personas (key) on delete set null;

comment on column public.ai_threads.agent is
  'Persona this conversation is with (ai_personas.key). Null = the house assistant.';

create index if not exists ai_threads_agent_idx
  on public.ai_threads (agent)
  where agent is not null;
