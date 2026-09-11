-- Channels is a member-level page, not a list of every district.
--
-- `browse_rooms()` returned every room a member could reach, and 59 of the 69
-- were district community groups — Tirupati, Srikakulam, Eluru, one per
-- district. A member scrolling for "UBM announcements" found it under fifty
-- place names, and the page read as a duplicate of Communities rather than as
-- the level surface it is meant to be.
--
-- A district group is already at home: it is read on that community's own page,
-- reached from Communities, and it belongs to the district rather than to the
-- platform. So the directory now excludes anything attached to a community.
--
-- Deliberately keyed on `community_id is null` rather than on `programme is not
-- null`. The rooms that remain are the ten level rooms — a cohort group and an
-- announcements channel for each of BOSS, UBM, MSGB, SIP and VKM — plus any
-- channel staff create by hand, which has no community either and would
-- otherwise be created in the admin and then be invisible everywhere.
--
-- `programme` is returned now so the page can say which level a room belongs
-- to. It is the older column, set when the cohort rooms were seeded, and it is
-- what the membership trigger keys on; the audience columns from 0204 gate who
-- may FIND and JOIN a room, which is a different question and still applies.
--
-- `admin_list_rooms()` is untouched: staff manage every room, district groups
-- included, and narrowing what they can see would take the district groups out
-- of the console that exists to run them.

-- The return columns change (programme is added), and Postgres will not let
-- CREATE OR REPLACE alter a function's output shape, so it is dropped first.
drop function if exists public.browse_rooms(text, text, int);

create function public.browse_rooms(
  p_query text default null,
  p_kind  text default null,
  p_limit int  default 100
)
returns table (
  id            uuid,
  kind          text,
  title         text,
  description   text,
  avatar_url    text,
  community_id  uuid,
  community_name text,
  programme     text,
  post_policy   text,
  join_policy   text,
  audience_all  boolean,
  audience_levels text[],
  member_count  bigint,
  last_message_at timestamptz,
  is_member     boolean,
  can_join      boolean
)
language sql
stable security definer
set search_path to 'public'
as $function$
  with me as (select auth.uid() as uid)
  select c.id,
         c.kind::text,
         c.title,
         c.description,
         c.avatar_url,
         c.community_id,
         null::text,
         c.programme,
         c.post_policy,
         c.join_policy,
         c.audience_all,
         c.audience_levels,
         (select count(*) from public.conversation_participants p
           where p.conversation_id = c.id and p.left_at is null),
         c.last_message_at,
         mine.user_id is not null,
         (mine.user_id is null
          and c.join_policy = 'open'
          and public.audience_allows(c.audience_all, c.audience_levels, (select uid from me)))
    from public.conversations c
    left join public.conversation_participants mine
      on mine.conversation_id = c.id
     and mine.user_id = (select uid from me)
     and mine.left_at is null
   where c.kind in ('group', 'channel')
     and c.archived_at is null
     -- District and community rooms are read on their community's own page.
     and c.community_id is null
     and (p_kind is null or c.kind::text = p_kind)
     and (p_query is null or p_query = ''
          or c.title ilike '%' || p_query || '%'
          or coalesce(c.description, '') ilike '%' || p_query || '%')
     and (mine.user_id is not null
          or (c.join_policy = 'open'
              and public.audience_allows(c.audience_all, c.audience_levels, (select uid from me))))
   -- Level order, so BOSS reads before VKM rather than alphabetically.
   order by (mine.user_id is not null) desc,
            public.uniklife_journey_rank(c.programme) nulls last,
            c.kind::text,
            c.title
   limit greatest(1, least(coalesce(p_limit, 100), 500));
$function$;

revoke all on function public.browse_rooms(text, text, int) from public, anon;
grant execute on function public.browse_rooms(text, text, int) to authenticated;
