-- ============================================================================
--  0195_member_levels_and_audience.sql
--
--  MEMBER LEVELS REPLACE SUBSCRIPTION TIERS.
--
--  Until now two different ideas decided what a member could reach:
--
--    * the Uniklife journey (boss → ubm → msgb → sip → vkm), a fact about who
--      the member is, shown on their profile;
--    * the subscription tier (free / pro / max), a fact about what they paid,
--      which gated course enrolment through `courses.min_plan`.
--
--  The platform no longer sells subscriptions — courses are bought through
--  affiliate offers, which carry their own destination link and never consulted
--  a plan. That leaves the tier deciding access to things nobody can buy any
--  more, which is the worst of both worlds: an invisible gate with no way past
--  it. So the journey stage becomes THE member level, and the one thing that
--  decides who sees a course, an event or a feed item.
--
--  WHAT THIS MIGRATION DOES
--
--    1. Every member has a level. `uniklife_journey` becomes NOT NULL,
--       defaulting to 'boss', and existing level-less rows are backfilled.
--    2. A reusable audience shape — `audience_all` + `audience_levels` — is
--       added to courses, events and posts.
--    3. Course enrolment is gated on level instead of plan, and the plan gate
--       is retired.
--
--  WHY `audience_all` IS A SEPARATE COLUMN, NOT AN EMPTY ARRAY
--
--  "Open to everyone" and "nobody has ticked a level yet" are different facts
--  that an empty array cannot tell apart. Collapsing them means one of two
--  bugs, and both are bad: either a half-configured course leaks to the whole
--  membership, or a course an admin meant for everyone silently shows to
--  nobody. The boolean makes the intent explicit and keeps the default — open —
--  true for every row that already exists.
--
--  WHY THE OLD TIER IS SNAPSHOT, NOT DROPPED
--
--  `courses.min_plan` recorded a real editorial decision — which courses were
--  premium. Levels do not mean the same thing, so translating 'pro' into a set
--  of levels here would be a guess, and a guess that silently hides courses.
--  Instead every course stays OPEN, and the old tier is copied to
--  `legacy_min_plan` so an admin can see what a course used to charge for while
--  they set its real audience. Nothing is lost; nothing is invented either.
-- ============================================================================

/* ---- 1. Every member has a level ---------------------------------------- */

-- Backfill before the constraint, or the NOT NULL below fails on live data.
update public.profiles
   set uniklife_journey = 'boss'
 where uniklife_journey is null;

alter table public.profiles
  alter column uniklife_journey set default 'boss';

alter table public.profiles
  alter column uniklife_journey set not null;

-- The check constraint from 0111 allowed NULL; it no longer needs to, and a
-- constraint that permits a value the column forbids is just noise to read.
alter table public.profiles
  drop constraint if exists profiles_uniklife_journey_check;

alter table public.profiles
  add constraint profiles_uniklife_journey_check
  check (uniklife_journey in ('boss','ubm','msgb','sip','vkm'));

comment on column public.profiles.uniklife_journey is
  'THE member level: boss | ubm | msgb | sip | vkm (ascending). Mandatory — every '
  'member holds one, defaulting to boss. Decides who sees a course, event or post '
  'via audience_all / audience_levels. Mirrored in src/lib/uniklife.ts, '
  'mobile/lib/uniklife.ts and uniklife_journey_rank().';

-- Enrolment is now implied by membership itself: everyone holds a level, so
-- everyone is enrolled. The column stays because reports and the importer read
-- it, but it can no longer disagree with the level.
update public.profiles set uniklife_enrolled = true where uniklife_enrolled is not true;

comment on column public.profiles.uniklife_enrolled is
  'Legacy companion to uniklife_journey. Now always true — every member holds a '
  'level since 0195. Kept so existing readers do not break.';

-- The index from 0111 was partial on "not null", which is now every row; a
-- plain index is what the admin level filter actually wants.
drop index if exists profiles_uniklife_journey_idx;
create index if not exists profiles_uniklife_journey_idx
  on public.profiles (uniklife_journey);

/* ---- 2. Consistency trigger, restated ------------------------------------
   A blank or unknown level coming from the importer or the admin must land on
   'boss' rather than raising, so that a spreadsheet with an empty cell imports
   a usable member instead of failing the row. An unknown *spelling*, though, is
   a typo worth catching — the check constraint still rejects it.
------------------------------------------------------------------------- */

create or replace function public.tg_uniklife_consistency()
returns trigger language plpgsql as $$
begin
  new.uniklife_journey := lower(nullif(btrim(coalesce(new.uniklife_journey, '')), ''));
  if new.uniklife_journey is null then
    new.uniklife_journey := 'boss';
  end if;
  new.uniklife_enrolled := true;
  return new;
end; $$;

drop trigger if exists trg_uniklife_consistency on public.profiles;
create trigger trg_uniklife_consistency
  before insert or update of uniklife_journey, uniklife_enrolled
  on public.profiles
  for each row execute function public.tg_uniklife_consistency();

/* ---- 3. The member's own level ------------------------------------------ */

create or replace function public.member_level(p_user uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(p.uniklife_journey, 'boss')
    from public.profiles p
   where p.id = p_user;
$$;

comment on function public.member_level(uuid) is
  'The member level that decides audience access: boss | ubm | msgb | sip | vkm.';

grant execute on function public.member_level(uuid) to anon, authenticated;

/* ---- 4. The audience shape ----------------------------------------------
   One pair of columns, the same on every gated table, so the rule reads the
   same way wherever it is applied and a reader who has understood it once has
   understood all three.
------------------------------------------------------------------------- */

do $$
declare
  t text;
begin
  foreach t in array array['courses', 'events', 'posts'] loop
    execute format($f$
      alter table public.%I
        add column if not exists audience_all boolean not null default true,
        add column if not exists audience_levels text[] not null default '{}'::text[]
    $f$, t);

    execute format($f$
      comment on column public.%I.audience_all is
        'True (the default) means every member sees this regardless of level. '
        'False means audience_levels decides.'
    $f$, t);

    execute format($f$
      comment on column public.%I.audience_levels is
        /* One literal, not three continued ones: an E'' escape string cannot be
           a continuation part of an implicit concatenation, and Postgres
           rejects the whole statement at that token. Nothing here needs
           escaping anyway. */
        'Member levels this is visible to when audience_all is false: any of boss | ubm | msgb | sip | vkm. Exact membership, not a minimum — {sip} means SIP only.'
    $f$, t);
  end loop;
end $$;

-- Every level named must be a real one. A typo here would hide content from
-- everybody with no error anywhere, which is exactly the kind of silent
-- failure that takes a week to notice.
do $$
declare
  t text;
begin
  foreach t in array array['courses', 'events', 'posts'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_audience_levels_check');
    execute format($f$
      alter table public.%I add constraint %I
        check (audience_levels <@ array['boss','ubm','msgb','sip','vkm']::text[])
    $f$, t, t || '_audience_levels_check');
  end loop;
end $$;

-- Feed and catalogue queries filter on these constantly; the partial index
-- covers the only rows that are not trivially visible.
create index if not exists courses_audience_idx on public.courses using gin (audience_levels)
  where audience_all = false;
create index if not exists events_audience_idx on public.events using gin (audience_levels)
  where audience_all = false;
create index if not exists posts_audience_idx on public.posts using gin (audience_levels)
  where audience_all = false;

/* ---- 5. Does this member pass this audience? ----------------------------- */

create or replace function public.audience_allows(
  p_all boolean,
  p_levels text[],
  p_user uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    -- Open to everyone, including signed-out visitors browsing the catalogue.
    when coalesce(p_all, true) then true
    when p_user is null then false
    -- A restricted row with no levels ticked reaches nobody. That is the
    -- honest reading of "restricted, audience unset", and it shows up
    -- immediately in the admin rather than leaking.
    when p_levels is null or array_length(p_levels, 1) is null then false
    else public.member_level(p_user) = any(p_levels)
  end;
$$;

comment on function public.audience_allows(boolean, text[], uuid) is
  'Whether a member of a given level passes an audience_all / audience_levels '
  'pair. Exact level match, not a minimum.';

grant execute on function public.audience_allows(boolean, text[], uuid) to anon, authenticated;

/* ---- 6. Course enrolment gates on level, not plan ------------------------
   Same shape as the plan gate it replaces (0136): the client hides the button,
   but `enrollments` is insertable by any owner, so the row itself is guarded.
   Staff and the service role bypass, because imports and admin grants enrol on
   a member's behalf and must not be second-guessed by a member-facing gate.
------------------------------------------------------------------------- */

create or replace function public.tg_enrollment_level_gate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_all boolean;
  v_levels text[];
  v_level text;
begin
  if (select auth.role()) = 'service_role' then return new; end if;
  if public.is_platform_staff() then return new; end if;

  select audience_all, audience_levels
    into v_all, v_levels
    from public.courses
   where id = new.course_id;

  if public.audience_allows(v_all, v_levels, new.user_id) then
    return new;
  end if;

  v_level := upper(coalesce(public.member_level(new.user_id), 'boss'));

  raise exception 'This course is not open to % members', v_level
    using errcode = '42501',
          hint = 'level_required',
          detail = format(
            '{"feature":"lms.course","reason":"not_in_level","levels":"%s"}',
            array_to_string(coalesce(v_levels, '{}'::text[]), ',')
          );
end;
$$;

drop trigger if exists trg_enrollment_plan_gate on public.enrollments;
create trigger trg_enrollment_level_gate
  before insert on public.enrollments
  for each row execute function public.tg_enrollment_level_gate();

/* ---- 7. Retire the plan gate --------------------------------------------
   The trigger is gone above; the function and the tier column follow. The tier
   is snapshot first — see the header for why it is not translated.
------------------------------------------------------------------------- */

alter table public.courses
  add column if not exists legacy_min_plan text;

update public.courses
   set legacy_min_plan = min_plan
 where legacy_min_plan is null
   and min_plan is not null
   and min_plan <> 'free';

comment on column public.courses.legacy_min_plan is
  'What this course used to charge for before subscriptions were removed (0195): '
  'pro | max, or null if it was always free. Read-only history — it gates nothing. '
  'Kept so an admin setting a course audience can see what it used to be.';

drop function if exists public.tg_enrollment_plan_gate() cascade;
drop function if exists public.course_min_plan(uuid) cascade;

alter table public.courses drop column if exists min_plan;

/* ---- 8. The feed respects the audience, in RLS -------------------------
   Posts are read by the web feed, the Expo feed, the single-post page, the
   sitemap and the public API. Filtering in each of those is five places to
   forget, and the one that gets forgotten is the leak. The policy is the one
   place all of them go through.

   This EXTENDS the 0094 policy rather than replacing its reasoning: the
   moderation clause and the visibility clause are reproduced verbatim, with
   the audience clause added. Author and staff still see everything, so a
   targeted post never disappears from the author's own profile.

   Note the default keeps every existing row visible: `audience_all` is true
   unless somebody deliberately set otherwise, and `audience_allows` short-
   circuits on it before it ever looks up a level.
-------------------------------------------------------------------------- */

drop policy if exists p_post_read on public.posts;
create policy p_post_read on public.posts for select
  using (
    ((admin_status = 'active')
     or (author_id = (select auth.uid()))
     or (select public.is_platform_staff()))
    and ((visibility = 'public'::public.visibility)
         or (author_id = (select auth.uid()))
         or ((visibility = any (array['connections'::public.visibility,
                                      'followers'::public.visibility,
                                      'communities'::public.visibility]))
             and public.is_connected(author_id))
         or (select public.is_platform_staff()))
    and (public.audience_allows(audience_all, audience_levels, (select auth.uid()))
         or (author_id = (select auth.uid()))
         or (select public.is_platform_staff()))
  );

/* ---- 9. Events respect the audience, in RLS ----------------------------
   Same reasoning as posts: the events list, the event page, the Expo app and
   the community event rail all read this table, and a client-side filter in
   each is a filter somebody forgets. The host and staff keep full sight of
   their own, or an organiser could not find the event they just created.

   Extends the 0037 policy verbatim rather than restating it differently —
   soft-delete and moderation still decide first, and the audience decides
   last.
-------------------------------------------------------------------------- */

drop policy if exists p_event_read on public.events;
create policy p_event_read on public.events for select
  using (
    deleted_at is null
    and (
      admin_status in ('active', 'pending')
      or host_id = auth.uid()
      or public.is_platform_admin()
      or public.is_platform_staff()
    )
    and (
      public.audience_allows(audience_all, audience_levels, auth.uid())
      or host_id = auth.uid()
      or public.is_platform_staff()
    )
  );
