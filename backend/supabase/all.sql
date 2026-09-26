-- UNIKLIFE V3 — ALL-IN-ONE. Paste once into the SQL Editor and Run.
-- Order: 0001 -> 0002 -> 0003 -> 0004 -> seed. Fresh project only.

-- ============================================================================
--  Uniklife V3 — 0001_init.sql
--  Core relational schema. Derived 1:1 from the front-end mock/store data model
--  (src/lib/mock.ts + src/lib/store.ts). Run this first, then 0002_security.sql.
--
--  Conventions
--   • uuid PKs via gen_random_uuid()      • timestamptz default now()
--   • *_id FKs cascade on delete          • denormalised counts kept by triggers
--   • profiles.id === auth.users.id       • enums mirror the TS union types
-- ============================================================================

create extension if not exists pgcrypto;   -- gen_random_uuid()
create extension if not exists pg_trgm;    -- fuzzy / typo-tolerant search
create extension if not exists vector;     -- pgvector — AI memory embeddings
-- create extension if not exists postgis; -- enable when Marketplace "Nearby map" ships

-- updated_at helper ----------------------------------------------------------
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;

-- ============================================================================
--  ENUMS  (mirror the TS union types)
-- ============================================================================
create type conn_state          as enum ('requested','connected');
create type reaction_kind       as enum ('like','celebrate','support','insightful','interested');
create type visibility          as enum ('public','connections','communities','followers');
create type post_kind           as enum ('update','question','requirement','achievement','poll');
create type media_kind          as enum ('image','video','doc');
create type notice_type         as enum ('connection','marketplace','business','event','community','system','security','payment','learning','ai');
create type notice_action       as enum ('connect','quote','view','reply','pay','review','chat');
create type notice_priority     as enum ('critical','important');
create type message_kind        as enum ('text','quote','invoice','meeting','product','card','location','ai');
create type membership_type     as enum ('public','approval_required','invite_only','paid','enterprise');
create type member_role         as enum ('owner','admin','moderator','mentor','expert','member');
create type lesson_type         as enum ('video','article','quiz','worksheet','assignment','certificate');
create type assignment_status   as enum ('todo','submitted','reviewed');
create type quote_status        as enum ('sent','accepted','countered','declined');
create type rfq_status          as enum ('open','closed','awarded');
create type verification_kind   as enum ('gst','msme','kyc','iso','startup_india','exporter');
create type verification_status as enum ('pending','verified','rejected');

-- ============================================================================
--  IDENTITY & SOCIAL GRAPH
-- ============================================================================
create table profiles (
  id                 uuid primary key references auth.users(id) on delete cascade,
  handle             text unique not null,
  name               text not null,
  role               text,
  company            text,
  city               text,
  bio                text,
  avatar_url         text,
  cover_url          text,
  verified           boolean not null default false,
  trust_score        int not null default 0,
  trust_level        smallint not null default 0 check (trust_level between 0 and 6),
  response_time      text,
  available_for_work boolean not null default false,
  phone              text,
  email              text,
  website            text,
  languages          text[] not null default '{}',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table connections (
  id           uuid primary key default gen_random_uuid(),
  requester_id uuid not null references profiles(id) on delete cascade,
  addressee_id uuid not null references profiles(id) on delete cascade,
  state        conn_state not null default 'requested',
  created_at   timestamptz not null default now(),
  unique (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);

create table follows (
  follower_id  uuid not null references profiles(id) on delete cascade,
  following_id uuid not null references profiles(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

-- ============================================================================
--  BUSINESSES & MARKETPLACE
-- ============================================================================
create table businesses (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid references profiles(id) on delete set null,
  name          text not null,
  slug          text unique not null,
  category      text,
  city          text,
  blurb         text,
  rating        numeric(2,1) not null default 0,
  review_count  int not null default 0,
  response_time text,
  years         int not null default 0,
  gst           boolean not null default false,
  gstin         text,
  msme          boolean not null default false,
  exporter      boolean not null default false,
  verified      boolean not null default false,
  trust_score   int not null default 0,
  logo_url      text,
  cover_url     text,
  phone         text,
  email         text,
  website       text,
  lat           double precision,
  lng           double precision,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table business_team (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  profile_id  uuid references profiles(id) on delete set null,
  name        text not null,
  role        text
);

create table products (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references businesses(id) on delete cascade,
  title         text not null,
  slug          text unique not null,
  description   text,
  price         numeric(12,2),
  currency      text not null default 'INR',
  unit          text,
  moq           text,
  city          text,
  rating        numeric(2,1) not null default 0,
  response_time text,
  icon          text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table product_media (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  kind       media_kind not null default 'image',
  url        text not null,
  label      text,
  position   int not null default 0
);

create table product_specs (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  key        text not null,
  value      text
);

create table rfqs (
  id         uuid primary key default gen_random_uuid(),
  buyer_id   uuid not null references profiles(id) on delete cascade,
  title      text not null,
  category   text,
  city       text,
  budget     text,
  quantity   text,
  status     rfq_status not null default 'open',
  quote_count int not null default 0,
  closes_at  timestamptz,
  created_at timestamptz not null default now()
);

create table quotes (
  id               uuid primary key default gen_random_uuid(),
  rfq_id           uuid references rfqs(id) on delete set null,
  from_business_id uuid references businesses(id) on delete set null,
  from_user_id     uuid references profiles(id) on delete set null,
  to_user_id       uuid references profiles(id) on delete cascade,
  ref              text,
  item             text,
  terms            text,
  total            numeric(12,2),
  lead_time        text,
  status           quote_status not null default 'sent',
  created_at       timestamptz not null default now()
);

-- Polymorphic reviews for business | product | course
create table reviews (
  id           uuid primary key default gen_random_uuid(),
  subject_type text not null check (subject_type in ('business','product','course')),
  subject_id   uuid not null,
  author_id    uuid not null references profiles(id) on delete cascade,
  rating       int not null check (rating between 1 and 5),
  body         text,
  created_at   timestamptz not null default now()
);

-- Universal bookmarks — replaces store.bookmarks (`${type}:${id}`)
create table saved_entities (
  user_id     uuid not null references profiles(id) on delete cascade,
  entity_type text not null,   -- business|product|event|community|course|post|media
  entity_id   text not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, entity_type, entity_id)
);

-- Product comparison tray — replaces store.compare
create table product_compare (
  user_id    uuid not null references profiles(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

-- ============================================================================
--  EVENTS
-- ============================================================================
create table events (
  id               uuid primary key default gen_random_uuid(),
  host_id          uuid references profiles(id) on delete set null,
  host_business_id uuid references businesses(id) on delete set null,
  host_name        text,
  title            text not null,
  slug             text unique not null,
  description      text,
  starts_at        timestamptz,
  mode             text,          -- Online | In-person
  city             text,
  cover_url        text,
  attendee_count   int not null default 0,
  created_at       timestamptz not null default now()
);

create table event_registrations (
  event_id   uuid not null references events(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- ============================================================================
--  FEED
-- ============================================================================
create table posts (
  id            uuid primary key default gen_random_uuid(),
  author_id     uuid not null references profiles(id) on delete cascade,
  kind          post_kind not null default 'update',
  text          text not null,
  visibility    visibility not null default 'public',
  rfq_id        uuid references rfqs(id) on delete set null,
  like_count    int not null default 0,
  comment_count int not null default 0,
  share_count   int not null default 0,
  created_at    timestamptz not null default now(),
  edited_at     timestamptz
);

create table post_media (
  id       uuid primary key default gen_random_uuid(),
  post_id  uuid not null references posts(id) on delete cascade,
  kind     media_kind not null default 'image',
  url      text not null,
  label    text,
  position int not null default 0
);

create table post_polls (
  post_id  uuid primary key references posts(id) on delete cascade,
  question text not null
);

create table poll_options (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references post_polls(post_id) on delete cascade,
  label      text not null,
  vote_count int not null default 0,
  position   int not null default 0
);

create table poll_votes (
  post_id   uuid not null references post_polls(post_id) on delete cascade,
  user_id   uuid not null references profiles(id) on delete cascade,
  option_id uuid not null references poll_options(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table reactions (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references posts(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  reaction   reaction_kind not null default 'like',
  created_at timestamptz not null default now(),
  unique (post_id, user_id)
);

create table comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references posts(id) on delete cascade,
  author_id  uuid not null references profiles(id) on delete cascade,
  parent_id  uuid references comments(id) on delete cascade,   -- threaded replies
  text       text not null,
  created_at timestamptz not null default now()
);

create table shares (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references posts(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  channel    text,   -- whatsapp | email | linkedin | copy | qr | pdf
  created_at timestamptz not null default now()
);

-- keep posts.like_count / comment_count in sync -----------------------------
create or replace function bump_like_count() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then update posts set like_count = like_count + 1 where id = new.post_id;
  elsif tg_op = 'DELETE' then update posts set like_count = greatest(0, like_count - 1) where id = old.post_id;
  end if; return null;
end; $$;
create trigger trg_reactions_count after insert or delete on reactions
  for each row execute function bump_like_count();

create or replace function bump_comment_count() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then update posts set comment_count = comment_count + 1 where id = new.post_id;
  elsif tg_op = 'DELETE' then update posts set comment_count = greatest(0, comment_count - 1) where id = old.post_id;
  end if; return null;
end; $$;
create trigger trg_comments_count after insert or delete on comments
  for each row execute function bump_comment_count();

-- ============================================================================
--  COMMUNITIES
-- ============================================================================
create table communities (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid references profiles(id) on delete set null,
  name         text not null,
  slug         text unique not null,
  type         text,           -- Industry | Association | Location | Interest | Startup | Mentorship
  category     text,
  blurb        text,
  cover_url    text,
  membership   membership_type not null default 'public',
  trust_score  int not null default 0,
  location     text,
  founded      text,
  member_count int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table community_members (
  community_id uuid not null references communities(id) on delete cascade,
  user_id      uuid not null references profiles(id) on delete cascade,
  role         member_role not null default 'member',
  badge        text,
  joined_at    timestamptz not null default now(),
  primary key (community_id, user_id)
);

create table community_channels (
  id           uuid primary key default gen_random_uuid(),
  community_id uuid not null references communities(id) on delete cascade,
  name         text not null,
  kind         text not null default 'text',   -- text | voice | read-only | ai
  position     int not null default 0
);

create table community_messages (
  id         uuid primary key default gen_random_uuid(),
  channel_id uuid not null references community_channels(id) on delete cascade,
  author_id  uuid not null references profiles(id) on delete cascade,
  text       text not null,
  created_at timestamptz not null default now()
);

create table discussions (
  id           uuid primary key default gen_random_uuid(),
  community_id uuid not null references communities(id) on delete cascade,
  author_id    uuid not null references profiles(id) on delete cascade,
  title        text not null,
  body         text,
  tag          text,            -- Pinned | Solved | Popular | Open
  pinned       boolean not null default false,
  solved       boolean not null default false,
  reply_count  int not null default 0,
  created_at   timestamptz not null default now()
);

create table discussion_replies (
  id            uuid primary key default gen_random_uuid(),
  discussion_id uuid not null references discussions(id) on delete cascade,
  author_id     uuid not null references profiles(id) on delete cascade,
  body          text not null,
  created_at    timestamptz not null default now()
);

create table community_resources (
  id           uuid primary key default gen_random_uuid(),
  community_id uuid not null references communities(id) on delete cascade,
  name         text not null,
  kind         text,            -- PDF | Video | Template | Scheme
  url          text,
  size         text,
  created_at   timestamptz not null default now()
);

create table community_jobs (
  id           uuid primary key default gen_random_uuid(),
  community_id uuid not null references communities(id) on delete cascade,
  poster_id    uuid references profiles(id) on delete set null,
  role         text not null,
  company      text,
  type         text,            -- Hiring | Referral | Internship | Remote
  location     text,
  pay          text,
  created_at   timestamptz not null default now()
);

-- ============================================================================
--  MESSAGING (DMs — 1:1 and group)
-- ============================================================================
create table conversations (
  id              uuid primary key default gen_random_uuid(),
  is_group        boolean not null default false,
  title           text,
  last_message    text,
  last_message_at timestamptz,
  created_at      timestamptz not null default now()
);

create table conversation_participants (
  conversation_id uuid not null references conversations(id) on delete cascade,
  user_id         uuid not null references profiles(id) on delete cascade,
  unread_count    int not null default 0,
  last_read_at    timestamptz,
  primary key (conversation_id, user_id)
);

create table messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  sender_id       uuid not null references profiles(id) on delete cascade,
  kind            message_kind not null default 'text',
  body            jsonb not null default '{}',   -- kind-specific payload (text/quote/invoice/…)
  created_at      timestamptz not null default now()
);

-- ============================================================================
--  NOTIFICATIONS
-- ============================================================================
create table notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles(id) on delete cascade,
  type        notice_type not null,
  text        text not null,
  actor_id    uuid references profiles(id) on delete set null,
  actions     notice_action[] not null default '{}',
  priority    notice_priority,
  count       int,
  entity_type text,
  entity_id   text,
  read        boolean not null default false,
  created_at  timestamptz not null default now()
);

create table notification_prefs (
  user_id          uuid primary key references profiles(id) on delete cascade,
  push             boolean not null default true,
  email            boolean not null default true,
  sms              boolean not null default false,
  whatsapp         boolean not null default false,
  quiet_start      time,
  quiet_end        time
);

create table devices (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles(id) on delete cascade,
  push_token text not null,
  platform   text,   -- web | ios | android
  created_at timestamptz not null default now(),
  unique (user_id, push_token)
);

-- ============================================================================
--  LEARNING & MENTORSHIP
-- ============================================================================
create table courses (
  id            uuid primary key default gen_random_uuid(),
  author_id     uuid references profiles(id) on delete set null,
  title         text not null,
  slug          text unique not null,
  mentor_name   text,
  description   text,
  duration      text,
  level         text,
  price         numeric(12,2) not null default 0,
  currency      text not null default 'INR',
  is_free       boolean not null default false,
  rating        numeric(2,1) not null default 0,
  learner_count int not null default 0,
  cover_url     text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table course_modules (
  id        uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  title     text not null,
  position  int not null default 0
);

create table lessons (
  id          uuid primary key default gen_random_uuid(),
  module_id   uuid not null references course_modules(id) on delete cascade,
  title       text not null,
  type        lesson_type not null default 'video',
  meta        text,
  content_url text,
  position    int not null default 0
);

create table enrollments (
  course_id   uuid not null references courses(id) on delete cascade,
  user_id     uuid not null references profiles(id) on delete cascade,
  enrolled_at timestamptz not null default now(),
  primary key (course_id, user_id)
);

-- replaces store.lessonsDone
create table lesson_progress (
  user_id      uuid not null references profiles(id) on delete cascade,
  lesson_id    uuid not null references lessons(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

create table course_notes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles(id) on delete cascade,
  lesson_id  uuid not null references lessons(id) on delete cascade,
  body       text,
  updated_at timestamptz not null default now(),
  unique (user_id, lesson_id)
);

create table assignments (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references courses(id) on delete cascade,
  title       text not null,
  description text,
  tag         text,   -- Marketing | Sales | Finance | …
  position    int not null default 0
);

create table assignment_submissions (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments(id) on delete cascade,
  user_id       uuid not null references profiles(id) on delete cascade,
  status        assignment_status not null default 'todo',
  evidence_url  text,
  score         int,
  ai_feedback   text,
  created_at    timestamptz not null default now(),
  unique (assignment_id, user_id)
);

create table certificates (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles(id) on delete cascade,
  course_id   uuid not null references courses(id) on delete cascade,
  verify_code text unique not null,
  issued_at   timestamptz not null default now(),
  unique (user_id, course_id)
);

create table mentors (
  id            uuid primary key default gen_random_uuid(),
  profile_id    uuid not null references profiles(id) on delete cascade,
  expertise     text,
  rate          text,
  rating        numeric(2,1) not null default 0,
  session_count int not null default 0,
  languages     text,
  bio           text,
  unique (profile_id)
);

create table mentor_sessions (
  id            uuid primary key default gen_random_uuid(),
  mentor_id     uuid not null references mentors(id) on delete cascade,
  user_id       uuid not null references profiles(id) on delete cascade,
  scheduled_for date,
  slot          text,
  status        text not null default 'booked',   -- booked | completed | cancelled
  notes         text,
  ai_summary    text,
  created_at    timestamptz not null default now()
);

create table challenges (
  id                uuid primary key default gen_random_uuid(),
  title             text not null,
  days              int not null,
  description       text,
  reward            text,
  participant_count int not null default 0,
  created_at        timestamptz not null default now()
);

create table challenge_participants (
  challenge_id uuid not null references challenges(id) on delete cascade,
  user_id      uuid not null references profiles(id) on delete cascade,
  joined_at    timestamptz not null default now(),
  primary key (challenge_id, user_id)
);

create table live_sessions (
  id        uuid primary key default gen_random_uuid(),
  title     text not null,
  host_id   uuid references profiles(id) on delete set null,
  host_name text,
  starts_at timestamptz,
  is_live   boolean not null default false,
  recording_url text
);

create table live_registrations (
  session_id uuid not null references live_sessions(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  primary key (session_id, user_id)
);

-- gamification
create table xp_ledger (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles(id) on delete cascade,
  points     int not null,
  reason     text,
  created_at timestamptz not null default now()
);

create table streaks (
  user_id     uuid primary key references profiles(id) on delete cascade,
  current     int not null default 0,
  longest     int not null default 0,
  last_active date
);

-- ============================================================================
--  TRUST, VERIFICATION & MODERATION
-- ============================================================================
create table verifications (
  id           uuid primary key default gen_random_uuid(),
  subject_type text not null,   -- profile | business
  subject_id   uuid not null,
  kind         verification_kind not null,
  status       verification_status not null default 'pending',
  evidence     jsonb,
  verified_at  timestamptz,
  created_at   timestamptz not null default now()
);

create table reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid not null references profiles(id) on delete cascade,
  subject_type text not null,   -- post | profile | business | product | comment | community
  subject_id   text not null,
  reason       text not null,
  detail       text,
  status       text not null default 'open',   -- open | reviewing | actioned | dismissed
  created_at   timestamptz not null default now()
);

create table audit_logs (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid references profiles(id) on delete set null,
  action       text not null,
  subject_type text,
  subject_id   text,
  meta         jsonb,
  created_at   timestamptz not null default now()
);

-- ============================================================================
--  AI OPERATING SYSTEM
-- ============================================================================
create table ai_threads (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles(id) on delete cascade,
  title      text,
  created_at timestamptz not null default now()
);

create table ai_messages (
  id         uuid primary key default gen_random_uuid(),
  thread_id  uuid not null references ai_threads(id) on delete cascade,
  role       text not null check (role in ('user','assistant','system')),
  content    text not null,
  created_at timestamptz not null default now()
);

-- AI long-term memory (pgvector retrieval)
create table ai_memory (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles(id) on delete cascade,
  key        text,
  value      text not null,
  embedding  vector(1536),
  created_at timestamptz not null default now()
);

create table ai_agents (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles(id) on delete cascade,
  kind       text not null,   -- sales | marketing | research | growth
  config     jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table ai_runs (
  id         uuid primary key default gen_random_uuid(),
  agent_id   uuid not null references ai_agents(id) on delete cascade,
  prompt     text,
  output     text,
  created_at timestamptz not null default now()
);

-- ============================================================================
--  SEARCH
-- ============================================================================
create table recent_searches (
  user_id    uuid not null references profiles(id) on delete cascade,
  query      text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, query)
);

-- ============================================================================
--  INDEXES
-- ============================================================================
create index on posts (author_id);
create index on posts (created_at desc);
create index on comments (post_id);
create index on reactions (post_id);
create index on products (business_id);
create index on quotes (to_user_id);
create index on messages (conversation_id, created_at desc);
create index on conversation_participants (user_id);
create index on notifications (user_id, read, created_at desc);
create index on community_messages (channel_id, created_at desc);
create index on lesson_progress (user_id);
create index on enrollments (user_id);

-- fuzzy search across the universal entities
create index on profiles   using gin (name gin_trgm_ops);
create index on businesses  using gin (name gin_trgm_ops);
create index on products    using gin (title gin_trgm_ops);
create index on communities using gin (name gin_trgm_ops);
create index on courses      using gin (title gin_trgm_ops);

-- AI memory ANN search (hnsw builds cleanly on an empty table)
create index on ai_memory using hnsw (embedding vector_cosine_ops);

-- ============================================================================
--  updated_at TRIGGERS
-- ============================================================================
create trigger t_profiles_updated    before update on profiles    for each row execute function set_updated_at();
create trigger t_businesses_updated   before update on businesses   for each row execute function set_updated_at();
create trigger t_products_updated     before update on products     for each row execute function set_updated_at();
create trigger t_communities_updated  before update on communities  for each row execute function set_updated_at();
create trigger t_courses_updated      before update on courses      for each row execute function set_updated_at();
create trigger t_course_notes_updated before update on course_notes for each row execute function set_updated_at();


-- ============================================================================
--  Uniklife V3 — 0002_security.sql
--  Auth → profile trigger, Row-Level Security, Storage buckets, Realtime.
--  Run AFTER 0001_init.sql.
--
--  Model: the anon/authenticated client only ever sees rows RLS allows.
--  Edge Functions use the service-role key, which BYPASSES RLS — that is how
--  notifications, AI writes, verification and payment webhooks mutate data.
-- ============================================================================

-- ---------------------------------------------------------------------------
--  Helper predicates (security definer so they can read despite RLS)
-- ---------------------------------------------------------------------------
create or replace function public.is_connected(other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from connections c
    where c.state = 'connected'
      and ((c.requester_id = auth.uid() and c.addressee_id = other)
        or (c.addressee_id = auth.uid() and c.requester_id = other)));
$$;

create or replace function public.is_conversation_participant(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from conversation_participants p
                 where p.conversation_id = cid and p.user_id = auth.uid());
$$;

create or replace function public.is_community_member(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from community_members m
                 where m.community_id = cid and m.user_id = auth.uid());
$$;

create or replace function public.is_community_admin(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from community_members m
                 where m.community_id = cid and m.user_id = auth.uid()
                   and m.role in ('owner','admin'));
$$;

create or replace function public.owns_business(bid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from businesses b where b.id = bid and b.owner_id = auth.uid());
$$;

-- ---------------------------------------------------------------------------
--  auth.users → profiles
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, handle, name, email, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'handle', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'name',   split_part(new.email, '@', 1)),
    new.email,
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  insert into public.notification_prefs (user_id) values (new.id) on conflict do nothing;
  return new;
end; $$;

do $$
begin
  drop trigger if exists on_auth_user_created on auth.users;
  create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();
exception when others then
  raise notice 'auth trigger skipped: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------------------
--  Enable RLS on every public table
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public'
      and tablename not like 'pg_%'
  loop
    execute format('alter table public.%I enable row level security;', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
--  POLICIES
--  Pattern:  public-read content → select using(true); writes → owner check.
--            user-owned rows     → all using(user_id = auth.uid()).
-- ---------------------------------------------------------------------------

-- profiles ------------------------------------------------------------------
create policy p_profiles_read   on profiles for select using (true);
create policy p_profiles_write  on profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy p_profiles_insert on profiles for insert with check (id = auth.uid());

-- connections ---------------------------------------------------------------
create policy p_conn_read   on connections for select using (auth.uid() in (requester_id, addressee_id));
create policy p_conn_insert on connections for insert with check (requester_id = auth.uid());
create policy p_conn_update on connections for update using (auth.uid() in (requester_id, addressee_id));
create policy p_conn_delete on connections for delete using (auth.uid() in (requester_id, addressee_id));

-- follows -------------------------------------------------------------------
create policy p_follows_read  on follows for select using (true);
create policy p_follows_write on follows for all using (follower_id = auth.uid()) with check (follower_id = auth.uid());

-- businesses & catalogue (public read, owner write) -------------------------
create policy p_biz_read  on businesses for select using (true);
create policy p_biz_write on businesses for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy p_team_read  on business_team for select using (true);
create policy p_team_write on business_team for all using (owns_business(business_id)) with check (owns_business(business_id));
create policy p_prod_read  on products for select using (true);
create policy p_prod_write on products for all using (owns_business(business_id)) with check (owns_business(business_id));
create policy p_pmedia_read  on product_media for select using (true);
create policy p_pmedia_write on product_media for all using (exists (select 1 from products p where p.id = product_id and owns_business(p.business_id)));
create policy p_pspec_read  on product_specs for select using (true);
create policy p_pspec_write on product_specs for all using (exists (select 1 from products p where p.id = product_id and owns_business(p.business_id)));

-- rfqs & quotes -------------------------------------------------------------
create policy p_rfq_read   on rfqs for select using (true);
create policy p_rfq_write  on rfqs for all using (buyer_id = auth.uid()) with check (buyer_id = auth.uid());
create policy p_quote_read on quotes for select using (auth.uid() in (to_user_id, from_user_id));
create policy p_quote_ins  on quotes for insert with check (from_user_id = auth.uid() or owns_business(from_business_id));
create policy p_quote_upd  on quotes for update using (auth.uid() in (to_user_id, from_user_id));

-- reviews -------------------------------------------------------------------
create policy p_review_read  on reviews for select using (true);
create policy p_review_write on reviews for all using (author_id = auth.uid()) with check (author_id = auth.uid());

-- saved / compare / recent searches (user-owned) ----------------------------
create policy p_saved   on saved_entities   for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_compare on product_compare  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_recent  on recent_searches  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- events --------------------------------------------------------------------
create policy p_event_read  on events for select using (true);
create policy p_event_write on events for all using (host_id = auth.uid()) with check (host_id = auth.uid());
create policy p_evreg on event_registrations for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- feed ----------------------------------------------------------------------
create policy p_post_read on posts for select
  using (visibility = 'public' or author_id = auth.uid()
         or (visibility in ('connections','followers','communities') and is_connected(author_id)));
create policy p_post_write on posts for all using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy p_postmedia_read  on post_media for select using (true);
create policy p_postmedia_write on post_media for all using (exists (select 1 from posts p where p.id = post_id and p.author_id = auth.uid()));
create policy p_poll_read  on post_polls for select using (true);
create policy p_poll_write on post_polls for all using (exists (select 1 from posts p where p.id = post_id and p.author_id = auth.uid()));
create policy p_pollopt_read  on poll_options for select using (true);
create policy p_pollopt_write on poll_options for all using (exists (select 1 from posts p where p.id = post_id and p.author_id = auth.uid()));
create policy p_pollvote on poll_votes for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_react_read  on reactions for select using (true);
create policy p_react_write on reactions for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_comment_read  on comments for select using (true);
create policy p_comment_write on comments for all using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy p_share on shares for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- communities ---------------------------------------------------------------
create policy p_comm_read  on communities for select using (true);
create policy p_comm_write on communities for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy p_cmem_read  on community_members for select using (true);
create policy p_cmem_join  on community_members for insert with check (user_id = auth.uid());
create policy p_cmem_leave on community_members for delete using (user_id = auth.uid() or is_community_admin(community_id));
create policy p_cmem_admin on community_members for update using (is_community_admin(community_id));
create policy p_cchan_read  on community_channels for select using (true);
create policy p_cchan_write on community_channels for all using (is_community_admin(community_id));
create policy p_cmsg_read  on community_messages for select
  using (exists (select 1 from community_channels ch where ch.id = channel_id and is_community_member(ch.community_id)));
create policy p_cmsg_write on community_messages for insert with check (author_id = auth.uid());
create policy p_disc_read  on discussions for select using (true);
create policy p_disc_write on discussions for all using (author_id = auth.uid() or is_community_admin(community_id)) with check (author_id = auth.uid() or is_community_admin(community_id));
create policy p_drep_read  on discussion_replies for select using (true);
create policy p_drep_write on discussion_replies for all using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy p_cres_read  on community_resources for select using (true);
create policy p_cres_write on community_resources for all using (is_community_admin(community_id));
create policy p_cjob_read  on community_jobs for select using (true);
create policy p_cjob_write on community_jobs for all using (poster_id = auth.uid() or is_community_admin(community_id));

-- messaging -----------------------------------------------------------------
create policy p_conv_read  on conversations for select using (is_conversation_participant(id));
create policy p_conv_ins   on conversations for insert with check (true);
create policy p_part_read  on conversation_participants for select using (is_conversation_participant(conversation_id));
create policy p_part_write on conversation_participants for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_msg_read   on messages for select using (is_conversation_participant(conversation_id));
create policy p_msg_write  on messages for insert with check (sender_id = auth.uid() and is_conversation_participant(conversation_id));

-- notifications -------------------------------------------------------------
create policy p_notif on notifications for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_nprefs on notification_prefs for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_device on devices for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- learning ------------------------------------------------------------------
create policy p_course_read  on courses for select using (true);
create policy p_course_write on courses for all using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy p_mod_read  on course_modules for select using (true);
create policy p_mod_write on course_modules for all using (exists (select 1 from courses c where c.id = course_id and c.author_id = auth.uid()));
create policy p_les_read  on lessons for select using (true);
create policy p_les_write on lessons for all using (exists (select 1 from course_modules m join courses c on c.id = m.course_id where m.id = module_id and c.author_id = auth.uid()));
create policy p_enroll on enrollments for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_lprog  on lesson_progress for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_cnote  on course_notes for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_assign_read on assignments for select using (true);
create policy p_asub on assignment_submissions for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_cert_read on certificates for select using (true);   -- public verification page
create policy p_cert_own  on certificates for insert with check (user_id = auth.uid());
create policy p_mentor_read  on mentors for select using (true);
create policy p_mentor_write on mentors for all using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy p_msess on mentor_sessions for all using (user_id = auth.uid() or exists (select 1 from mentors m where m.id = mentor_id and m.profile_id = auth.uid()));
create policy p_chal_read on challenges for select using (true);
create policy p_cpart on challenge_participants for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_live_read on live_sessions for select using (true);
create policy p_lreg on live_registrations for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_xp_read on xp_ledger for select using (user_id = auth.uid());
create policy p_streak on streaks for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- trust & moderation --------------------------------------------------------
create policy p_verif_read on verifications for select using (true);
create policy p_report_ins  on reports for insert with check (reporter_id = auth.uid());
create policy p_report_read on reports for select using (reporter_id = auth.uid());
-- audit_logs: no client policy → only service role can read/write.

-- AI ------------------------------------------------------------------------
create policy p_aithread on ai_threads for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_aimsg on ai_messages for all using (exists (select 1 from ai_threads t where t.id = thread_id and t.user_id = auth.uid()));
create policy p_aimem on ai_memory for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_aiagent on ai_agents for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_airun on ai_runs for all using (exists (select 1 from ai_agents a where a.id = agent_id and a.user_id = auth.uid()));

-- ============================================================================
--  STORAGE BUCKETS
-- ============================================================================
do $$
begin
  insert into storage.buckets (id, name, public) values
    ('avatars',       'avatars',       true),
    ('covers',        'covers',        true),
    ('post-media',    'post-media',    true),
    ('product-media', 'product-media', true),
    ('community',     'community',     true),
    ('course-content','course-content',false),   -- premium videos — signed URLs only
    ('certificates',  'certificates',  true),
    ('resources',     'resources',     false)     -- gated downloads — signed URLs
  on conflict (id) do nothing;

  -- public buckets: world-readable, owner-writable
  create policy p_stor_read on storage.objects for select
    using (bucket_id in ('avatars','covers','post-media','product-media','community','certificates'));
  create policy p_stor_write on storage.objects for insert to authenticated
    with check (bucket_id in ('avatars','covers','post-media','product-media','community','certificates','course-content','resources'));
  create policy p_stor_update on storage.objects for update to authenticated using (owner = auth.uid());
  create policy p_stor_delete on storage.objects for delete to authenticated using (owner = auth.uid());
exception when others then
  raise notice 'storage setup skipped: %', sqlerrm;
end $$;

-- ============================================================================
--  REALTIME  (rows stream to subscribed, RLS-authorised clients)
-- ============================================================================
alter publication supabase_realtime add table messages;
alter publication supabase_realtime add table conversations;
alter publication supabase_realtime add table conversation_participants;
alter publication supabase_realtime add table notifications;
alter publication supabase_realtime add table community_messages;
alter publication supabase_realtime add table discussions;
alter publication supabase_realtime add table reactions;
alter publication supabase_realtime add table comments;

-- ============================================================================
--  DATA API GRANTS
--  Recent Supabase does NOT auto-expose new tables to the API roles, so grant
--  explicitly. RLS (above) still governs which ROWS each role actually sees.
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to anon, authenticated;
grant insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

alter default privileges in schema public grant select on tables to anon, authenticated;
alter default privileges in schema public grant insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to anon, authenticated;


-- ============================================================================
--  Uniklife V3 — 0003_architecture.sql
--  Architecture upgrades on top of 0001/0002: UUID v7, multi-tenancy,
--  soft-delete + audit columns, a domain-event outbox, a partitioned analytics
--  table, recommendations & system settings, plus RLS for the new tables.
--  Run AFTER 0001_init.sql and 0002_security.sql.
-- ============================================================================

-- ---------------------------------------------------------------------------
--  1. UUID v7 — time-sortable IDs when pg_uuidv7 (or PG18 uuidv7()) is present,
--     else a v4 fallback so nothing depends on an extension being installed.
--     No `create extension` here — enable pg_uuidv7 in the dashboard to upgrade.
-- ---------------------------------------------------------------------------
create or replace function app_uuid() returns uuid
language plpgsql volatile as $$
begin
  begin
    return uuid_generate_v7();          -- from pg_uuidv7 / PG18 if available
  exception when undefined_function then
    return gen_random_uuid();           -- safe fallback (v4)
  end;
end $$;

-- ---------------------------------------------------------------------------
--  2. Multi-tenancy — organizations & memberships (RBAC per org)
-- ---------------------------------------------------------------------------
create type org_role as enum ('owner', 'admin', 'manager', 'editor', 'moderator', 'member', 'guest');

create table organizations (
  id         uuid primary key default app_uuid(),
  name       text not null,
  slug       text unique not null,
  plan       text not null default 'free',
  metadata   jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table organization_members (
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id         uuid not null references profiles(id) on delete cascade,
  role            org_role not null default 'member',
  created_at      timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create trigger t_org_updated before update on organizations for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
--  3. Common columns — multi-tenant + soft delete + optimistic version + audit
--     added to the core content tables. Plus a "live rows" partial index so
--     the common `where deleted_at is null` stays fast.
-- ---------------------------------------------------------------------------
do $$
declare tbl text;
begin
  foreach tbl in array array['posts', 'businesses', 'products', 'communities', 'courses', 'rfqs', 'quotes', 'reviews', 'events'] loop
    execute format('alter table public.%I add column if not exists organization_id uuid references organizations(id) on delete set null;', tbl);
    execute format('alter table public.%I add column if not exists created_by uuid references profiles(id) on delete set null;', tbl);
    execute format('alter table public.%I add column if not exists updated_by uuid references profiles(id) on delete set null;', tbl);
    execute format('alter table public.%I add column if not exists deleted_at timestamptz;', tbl);
    execute format('alter table public.%I add column if not exists metadata jsonb not null default ''{}'';', tbl);
    execute format('alter table public.%I add column if not exists version int not null default 1;', tbl);
    execute format('create index if not exists %I on public.%I (created_at desc) where deleted_at is null;', tbl || '_live_idx', tbl);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
--  4. Domain-event outbox — every write can emit an event that consumers
--     (analytics, notifications, AI, search, CRM) drain asynchronously.
--     Named domain_events: `events` is already the calendar-events table (0001).
-- ---------------------------------------------------------------------------
create table domain_events (
  id              uuid primary key default app_uuid(),
  topic           text not null,             -- post.created, rfq.created, order.completed …
  aggregate_type  text,
  aggregate_id    text,
  actor_id        uuid references profiles(id) on delete set null,
  organization_id uuid,
  payload         jsonb not null default '{}',
  processed_at    timestamptz,               -- null until a consumer handles it
  created_at      timestamptz not null default now()
);
create index on domain_events (created_at) where processed_at is null;   -- the drain cursor

-- security definer so the emit can insert into domain_events despite its RLS
create or replace function emit_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.domain_events (topic, aggregate_type, aggregate_id, payload)
  values (tg_argv[0], tg_table_name, new.id::text, to_jsonb(new));
  return new;
end $$;

create trigger trg_post_created  after insert on posts for each row execute function emit_event('post.created');
create trigger trg_rfq_created   after insert on rfqs  for each row execute function emit_event('rfq.created');
create trigger trg_order_created after insert on quotes for each row execute function emit_event('quote.created');

-- ---------------------------------------------------------------------------
--  5. Analytics events — high-volume, partitioned by day (range on created_at).
--     A scheduler (pg_cron / pg_partman) pre-creates tomorrow's partition.
-- ---------------------------------------------------------------------------
create table analytics_events (
  id              uuid not null default app_uuid(),
  user_id         uuid,
  organization_id uuid,
  name            text not null,
  props           jsonb not null default '{}',
  created_at      timestamptz not null default now(),
  primary key (id, created_at)
) partition by range (created_at);

create table analytics_events_default    partition of analytics_events default;
create table analytics_events_2026_07_24 partition of analytics_events
  for values from ('2026-07-24 00:00:00+00') to ('2026-07-25 00:00:00+00');
create index on analytics_events (name, created_at desc);

-- ---------------------------------------------------------------------------
--  6. Recommendations — materialised per user, refreshed by the rec engine.
-- ---------------------------------------------------------------------------
create table recommendations (
  id          uuid primary key default app_uuid(),
  user_id     uuid not null references profiles(id) on delete cascade,
  entity_type text not null,
  entity_id   text not null,
  score       numeric(5, 4) not null default 0,
  reasons     text[] not null default '{}',
  shown       boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (user_id, entity_type, entity_id)
);
create index on recommendations (user_id, score desc);

-- ---------------------------------------------------------------------------
--  7. System settings — admin-managed platform config (key/value jsonb).
-- ---------------------------------------------------------------------------
create table system_settings (
  key        text primary key,
  value      jsonb not null default '{}',
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
--  8. Extra indexes — GIN on jsonb metadata for flexible attribute search.
-- ---------------------------------------------------------------------------
create index on businesses using gin (metadata);
create index on products   using gin (metadata);

-- ---------------------------------------------------------------------------
--  9. RLS for the new tables
-- ---------------------------------------------------------------------------
alter table organizations        enable row level security;
alter table organization_members enable row level security;
alter table domain_events        enable row level security;
alter table analytics_events     enable row level security;
alter table recommendations      enable row level security;
alter table system_settings      enable row level security;

create or replace function public.is_org_member(oid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from organization_members m where m.organization_id = oid and m.user_id = auth.uid());
$$;

create policy p_org_read   on organizations for select using (is_org_member(id));
create policy p_org_write  on organizations for all
  using (exists (select 1 from organization_members m where m.organization_id = id and m.user_id = auth.uid() and m.role in ('owner', 'admin')));
create policy p_orgmem_read on organization_members for select using (is_org_member(organization_id));
create policy p_orgmem_self on organization_members for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_rec         on recommendations for all using (user_id = auth.uid()) with check (user_id = auth.uid());
-- domain_events / analytics_events / system_settings: no client policy → service-role only.

-- Data-API grants for the new tables (RLS still governs rows).
grant select on organizations, organization_members, recommendations to anon, authenticated;
grant insert, update, delete on organization_members, recommendations to authenticated;

-- ---------------------------------------------------------------------------
--  10. Realtime — stream new domain events to authorised consumers.
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table domain_events;
alter publication supabase_realtime add table recommendations;


-- ============================================================================
--  Uniklife V3 — 0004_realtime_content.sql
--  Stream the public content tables so the app updates live: list screens
--  subscribe to postgres_changes and refetch on any insert/update/delete.
--  RLS still governs which rows each subscriber may see.
--  Run AFTER 0003_architecture.sql.
-- ============================================================================

do $$
declare t text;
begin
  foreach t in array array['businesses', 'products', 'communities', 'courses', 'events', 'rfqs', 'posts'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I;', t);
    exception when duplicate_object then
      raise notice '% already on the realtime publication', t;
    end;
  end loop;
end $$;


-- ============================================================================
--  Uniklife V3 — seed.sql   (loaded by `supabase db reset`, after migrations)
--
--  Seeds PUBLIC content only — businesses, products, communities, courses,
--  events, challenges, live sessions. Owner/author/host FKs are left NULL
--  (all nullable) so this loads with no auth.users. User-owned data (profiles,
--  posts, messages, enrolments) is created at runtime once Auth is wired.
--  Idempotent: re-running `db reset` is safe (on conflict do nothing).
-- ============================================================================

-- Businesses -----------------------------------------------------------------
insert into businesses (name, slug, category, city, blurb, rating, review_count, response_time, years, gst, exporter, verified, trust_score) values
 ('Meraki Textiles','meraki-textiles','Textiles & Apparel','Surat','GOTS-certified organic cotton mill supplying D2C apparel brands across 14 countries.',4.9,212,'~30 min',9,true,true,true,98),
 ('Mehta Precision Works','mehta-precision-works','Precision Engineering','Rajkot','CNC turning & 5-axis machining for brass, SS and aluminium to 5-micron tolerance.',4.8,168,'~1 hr',14,true,true,true,96),
 ('Singh Packaging Industries','singh-packaging-industries','Packaging','Ludhiana','Corrugated boxes, laminates and custom retail packaging for FMCG and e-commerce.',4.6,140,'~2 hrs',18,true,false,true,92),
 ('GreenLeaf Organics','greenleaf-organics','Food & FMCG','Coimbatore','Cold-pressed oils and organic staples with NPOP certification and EU export readiness.',4.7,96,'~1 hr',6,true,true,true,94),
 ('LogiSwift Freight','logiswift-freight','Logistics','Pune','Dedicated FTL and part-load lanes across West & North India with live tracking.',4.5,88,'~40 min',5,true,false,true,90),
 ('Craftora Home Decor','craftora-home-decor','Home & Decor','Jaipur','Handcrafted ceramic and brass decor from Jaipur artisan clusters, retail-ready packaging.',4.9,74,'~45 min',4,true,true,true,98)
on conflict (slug) do nothing;

-- Products (linked to businesses by slug) -------------------------------------
insert into products (business_id, title, slug, price, unit, moq, city, rating, response_time, icon) values
 ((select id from businesses where slug='mehta-precision-works'),'Brass CNC turned components','brass-cnc-turned-components',18,'/pc','MOQ 5,000','Rajkot',4.8,'~1 hr','cog'),
 ((select id from businesses where slug='meraki-textiles'),'Organic cotton fabric (GOTS)','organic-cotton-fabric-gots',240,'/metre','MOQ 500','Surat',4.9,'~30 min','shirt'),
 ((select id from businesses where slug='singh-packaging-industries'),'Corrugated packaging boxes','corrugated-packaging-boxes',12,'/pc','MOQ 10,000','Ludhiana',4.6,'~2 hrs','box'),
 ((select id from businesses where slug='greenleaf-organics'),'Cold-pressed coconut oil','cold-pressed-coconut-oil',320,'/litre','MOQ 200','Coimbatore',4.7,'~1 hr','leaf'),
 ((select id from businesses where slug='craftora-home-decor'),'Handcrafted ceramic decor set','handcrafted-ceramic-decor-set',1450,'/set','MOQ 50','Jaipur',4.9,'~45 min','lamp'),
 ((select id from businesses where slug='meraki-textiles'),'LED high-bay lights, 150W','led-high-bay-lights-150w',2899,'/pc','MOQ 100','Ahmedabad',4.5,'~3 hrs','zap')
on conflict (slug) do nothing;

-- Communities ----------------------------------------------------------------
insert into communities (name, slug, type, category, blurb, membership, trust_score, location, founded, member_count) values
 ('Surat Textile Exporters','surat-textile-exporters','Industry','Textiles','A verified network of textile manufacturers, exporters and sourcing agents across Gujarat.','approval_required',91,'Surat, Gujarat','2021',12400),
 ('MSME Manufacturers Hub','msme-manufacturers-hub','Association','Manufacturing','India''s largest cross-sector MSME community — machinery, sourcing, compliance and schemes.','public',88,'Pan-India','2020',21200),
 ('Hyderabad Business Network','hyderabad-business-network','Location','Local','Founders, MSMEs and professionals across Hyderabad. Monthly meetups, local B2B deals, hiring.','public',86,'Hyderabad, Telangana','2022',6800),
 ('D2C Brand Builders','d2c-brand-builders','Interest','E-commerce','For consumer brand founders — performance marketing, packaging, retention and fundraising.','public',84,'Pan-India','2022',9600),
 ('SaaS Founders India','saas-founders-india','Startup','Technology','Bootstrapped and funded SaaS founders shipping from India to the world.','approval_required',90,'Pan-India','2021',8100),
 ('Women Entrepreneurs of India','women-entrepreneurs-of-india','Mentorship','Community','A mentorship-first community for women building businesses.','approval_required',93,'Pan-India','2020',15300)
on conflict (slug) do nothing;

-- Courses --------------------------------------------------------------------
insert into courses (title, slug, mentor_name, duration, level, price, is_free, rating, learner_count) values
 ('Export Documentation Masterclass','export-documentation-masterclass','Ananya Iyer','4h 20m','Intermediate',1499,false,4.7,2100),
 ('WhatsApp & Digital Marketing for MSMEs','whatsapp-digital-marketing-for-msmes','Farhan Qureshi','3h 10m','Beginner',0,true,4.5,9800),
 ('Raise Your First Round','raise-your-first-round','Meera Nair','5h 45m','Advanced',2999,false,4.8,1400),
 ('Lean Manufacturing 101','lean-manufacturing-101','R. Subramaniam','2h 50m','Beginner',999,false,4.6,3600)
on conflict (slug) do nothing;

-- Events ---------------------------------------------------------------------
insert into events (title, slug, host_name, starts_at, mode, city, attendee_count) values
 ('MSME Export Summit 2026','msme-export-summit-2026','FIEO × Uniklife','2026-07-24 10:00:00+05:30','In-person','Mumbai',1240),
 ('Founder Growth Circle — Monthly Meetup','founder-growth-circle-monthly-meetup','ScaleUp Studio','2026-07-19 18:00:00+05:30','In-person','Bengaluru',180),
 ('GST for D2C Brands — Live Q&A','gst-for-d2c-brands-live-q-a','ClearBooks','2026-07-21 16:00:00+05:30','Online',null,3400),
 ('Textile Sourcing Expo','textile-sourcing-expo','Surat Textile Exporters','2026-08-02 10:00:00+05:30','In-person','Surat',2100)
on conflict (slug) do nothing;

-- Challenges & live sessions --------------------------------------------------
insert into challenges (title, days, description, reward, participant_count) values
 ('7-Day Lead Sprint',7,'Book 10 sales conversations in a week.','Badge + ₹500 credit',2400),
 ('14-Day Content Engine',14,'Post daily and grow your audience.','Creator badge',1800),
 ('30-Day Revenue Push',30,'Grow monthly revenue by 20%.','Certificate',3100),
 ('90-Day Export Launch',90,'Land your first export order.','Gold badge + feature',940)
on conflict do nothing;

insert into live_sessions (title, host_name, starts_at, is_live) values
 ('AMA: Cracking export finance','Ananya Iyer','2026-07-13 18:00:00+05:30',true),
 ('Landing pages that convert','Kavya Reddy','2026-07-14 11:00:00+05:30',false),
 ('GST for D2C brands — live Q&A','ClearBooks','2026-07-18 16:00:00+05:30',false)
on conflict do nothing;
