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
