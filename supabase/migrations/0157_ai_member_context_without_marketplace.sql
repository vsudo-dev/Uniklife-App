-- ============================================================================
--  0157_ai_member_context_without_marketplace.sql
--
--  The member snapshot Unik AI answers from, rebuilt for a platform with no
--  marketplace and no ratings.
--
--  Same silent failure as 0156. 0151 dropped public.products, public.rfqs,
--  public.quotes and public.product_enquiries; 0155 dropped businesses.rating
--  and businesses.review_count. ai_member_context, last defined in 0113, read
--  all six. Postgres does not record table or column references made inside a
--  function body, so both migrations completed cleanly and left this function
--  raising "relation does not exist" on its very first statement. The
--  ai-gateway edge function treats a failed context call as "no context" and
--  carries on, so the assistant stopped knowing anything about the member
--  asking — and never said so.
--
--  This is 0113's function with those six references removed, and nothing else
--  touched. Profile, plan, businesses, network, inbox, content, engagement,
--  learning and remembered facts are byte-identical to 0113 and keep returning
--  what they always did.
--
--  WHAT THE SNAPSHOT NO LONGER CARRIES
--    catalogue           products is gone
--    my_rfqs             rfqs is gone
--    matching_open_rfqs  rfqs is gone
--    quotes              quotes is gone
--    enquiries           product_enquiries is gone
--    businesses[].rating / .review_count
--
--  The keys are removed rather than returned as empty objects. An empty
--  `quotes: {}` invites the model to say "you have no quotes", which is a claim
--  about a feature that no longer exists; an absent key simply gives it nothing
--  to say. The matching prompt changes are in supabase/functions/ai-gateway.
--
--  The catalogue is NOT re-pointed at catalogue_items here. 0153's catalogue is
--  a shopfront with a name and photographs — no price, no MOQ, no quoting — so
--  feeding it through a key the prompt still describes in trading terms would
--  reintroduce exactly the wrong vocabulary. Giving the assistant the new
--  catalogue is its own piece of work, with its own prompt.
--
--  PRIVACY is unchanged from 0113, deliberately:
--    * Everything is scoped to p_user — their own rows and their own businesses.
--    * Direct messages contribute COUNTS AND TIMING ONLY. No message body is
--      ever read, not even the member's own: chat is where the other side's
--      words live, and they did not ask an assistant anything.
--    * security definer, service_role only. Anon and authenticated cannot call
--      it, so it can never be used to profile somebody else.
-- ============================================================================

create or replace function public.ai_member_context(p_user uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_profile      jsonb;
  v_plan         jsonb;
  v_businesses   jsonb;
  v_biz_ids      uuid[];
  v_network      jsonb;
  v_inbox        jsonb;
  v_content      jsonb;
  v_behaviour    jsonb;
  v_learning     jsonb;
  v_memory       jsonb;
begin
  if p_user is null then
    return jsonb_build_object('error', 'no user');
  end if;

  /* ---- Who is asking ---------------------------------------------------- */
  select to_jsonb(x) into v_profile
  from (
    select p.name, p.handle, p.headline, p.role, p.business_role, p.company,
           p.industry, p.city, p.district, p.state, p.country,
           p.trust_score, p.verified, p.response_time, p.languages,
           p.looking_for, p.interests, p.uniklife_journey,
           (p.onboarding_completed_at is not null) as onboarded,
           -- Cheap profile-completeness read so the assistant can give an
           -- honest "your profile is thin here" instead of guessing.
           (case when coalesce(p.about, '') <> '' then 1 else 0 end
          + case when coalesce(p.headline, '') <> '' then 1 else 0 end
          + case when coalesce(p.avatar_url, '') <> '' then 1 else 0 end
          + case when coalesce(p.city, '') <> '' then 1 else 0 end
          + case when coalesce(p.industry, '') <> '' then 1 else 0 end) as profile_fields_filled,
           5 as profile_fields_total
    from public.profiles p
    where p.id = p_user
  ) x;

  select to_jsonb(x) into v_plan
  from (
    select s.plan_key, s.status, s.cycle, s.current_period_end
    from public.user_subscriptions s
    where s.user_id = p_user
  ) x;

  /* ---- Businesses they own or work in -----------------------------------
     rating and review_count used to sit between health_score and
     follower_count. They went in 0155 along with the idea of scoring a member,
     so trust and health are now the only standing this snapshot reports. */
  select coalesce(jsonb_agg(to_jsonb(b) order by b.name), '[]'::jsonb),
         coalesce(array_agg(b.id), '{}')
    into v_businesses, v_biz_ids
  from (
    select distinct on (bz.id)
           bz.id, bz.name, bz.category, bz.industry, bz.business_type,
           bz.city, bz.district, bz.gst, bz.msme, bz.exporter, bz.verified,
           bz.trust_score, bz.health_score,
           bz.follower_count, bz.years, bz.plan_key, bz.published,
           coalesce(bm.role::text, case when bz.owner_id = p_user then 'owner' end) as my_role
    from public.businesses bz
    left join public.business_members bm
           on bm.business_id = bz.id and bm.user_id = p_user and bm.status = 'active'
    where bz.deleted_at is null
      and (bz.owner_id = p_user or bm.user_id = p_user)
  ) b;

  /* ---- Network ---------------------------------------------------------- */
  select jsonb_build_object(
           'connections', (
             select count(*) from public.connections c
             where c.state = 'connected'
               and (c.requester_id = p_user or c.addressee_id = p_user)),
           'requests_incoming', (
             select count(*) from public.connections c
             where c.state = 'requested' and c.addressee_id = p_user),
           'following_people', (select count(*) from public.follows f where f.follower_id = p_user),
           'followers_people', (select count(*) from public.follows f where f.following_id = p_user),
           'following_businesses', (select count(*) from public.business_followers bf where bf.user_id = p_user),
           'my_business_followers', (
             select count(*) from public.business_followers bf
             where bf.business_id = any(v_biz_ids)),
           'communities', (select count(*) from public.community_members cm where cm.user_id = p_user),
           'events_registered', (select count(*) from public.event_registrations er where er.user_id = p_user)
         )
    into v_network;

  /* ---- Inbox: counts and timing only, never content --------------------- */
  select jsonb_build_object(
           'conversations', (
             select count(*) from public.conversation_participants cp
             where cp.user_id = p_user),
           'unread_total', coalesce((
             select sum(cp.unread_count) from public.conversation_participants cp
             where cp.user_id = p_user), 0),
           'conversations_active_7d', (
             select count(*)
             from public.conversation_participants cp
             join public.conversations cv on cv.id = cp.conversation_id
             where cp.user_id = p_user and cv.last_message_at > now() - interval '7 days'),
           'messages_sent_30d', (
             select count(*) from public.messages m
             where m.sender_id = p_user
               and m.deleted_at is null
               and m.created_at > now() - interval '30 days'),
           -- Median minutes from somebody else's message to this member's next
           -- reply in the same conversation. This is the response-time claim the
           -- product makes about members, computed rather than asserted.
           'median_reply_minutes', (
             select round(percentile_cont(0.5) within group (
                      order by extract(epoch from (mine.created_at - theirs.created_at)) / 60.0
                    )::numeric, 1)
             from public.messages mine
             join lateral (
               select m2.created_at
               from public.messages m2
               where m2.conversation_id = mine.conversation_id
                 and m2.sender_id <> p_user
                 and m2.deleted_at is null
                 and m2.created_at < mine.created_at
               order by m2.created_at desc
               limit 1
             ) theirs on true
             where mine.sender_id = p_user
               and mine.deleted_at is null
               and mine.created_at > now() - interval '90 days')
         )
    into v_inbox;

  /* ---- What they publish, and how it lands ------------------------------ */
  select jsonb_build_object(
           'posts_total', count(*),
           'posts_30d', count(*) filter (where p.created_at > now() - interval '30 days'),
           'reactions_received', coalesce(sum(p.like_count), 0),
           'comments_received', coalesce(sum(p.comment_count), 0),
           'shares_received', coalesce(sum(p.share_count), 0),
           'avg_reactions_per_post', case when count(*) > 0
             then round((coalesce(sum(p.like_count), 0)::numeric / count(*)), 1) else 0 end,
           'last_posted_at', max(p.created_at),
           'top_posts', coalesce(
             (select jsonb_agg(to_jsonb(x))
                from (
                  select left(coalesce(p2.text, ''), 140) as text, p2.kind::text,
                         p2.like_count, p2.comment_count, p2.created_at
                  from public.posts p2
                  where p2.author_id = p_user and p2.deleted_at is null
                  order by (coalesce(p2.like_count, 0) + coalesce(p2.comment_count, 0) * 2) desc
                  limit 5
                ) x), '[]'::jsonb)
         )
    into v_content
  from public.posts p
  where p.author_id = p_user and p.deleted_at is null;

  /* ---- What they engage with — the interest signal ---------------------- */
  select jsonb_build_object(
           'reactions_given_90d', (
             select count(*) from public.reactions r
             where r.user_id = p_user and r.created_at > now() - interval '90 days'),
           'comments_given_90d', (
             select count(*) from public.comments c
             where c.author_id = p_user and c.created_at > now() - interval '90 days'),
           'saved_items', (select count(*) from public.saved_entities se where se.user_id = p_user),
           -- Who they keep reacting to: the clearest read on what this member
           -- actually cares about, as opposed to what they told onboarding.
           'engages_most_with', coalesce(
             (select jsonb_agg(to_jsonb(x))
                from (
                  select pr.name, pr.company, pr.industry, count(*) as interactions
                  from public.reactions r
                  join public.posts po on po.id = r.post_id and po.deleted_at is null
                  join public.profiles pr on pr.id = po.author_id
                  where r.user_id = p_user
                    and po.author_id <> p_user
                    and r.created_at > now() - interval '90 days'
                  group by pr.name, pr.company, pr.industry
                  order by count(*) desc
                  limit 5
                ) x), '[]'::jsonb),
           'topics_engaged', coalesce(
             (select jsonb_agg(distinct po.kind::text)
                from public.reactions r
                join public.posts po on po.id = r.post_id
                where r.user_id = p_user
                  and r.created_at > now() - interval '90 days'), '[]'::jsonb)
         )
    into v_behaviour;

  select jsonb_build_object(
           'streak_days', (select s.current from public.streaks s where s.user_id = p_user),
           'xp', coalesce((select sum(x.points) from public.xp_ledger x where x.user_id = p_user), 0),
           'courses_enrolled', (select count(*) from public.enrollments e where e.user_id = p_user)
         )
    into v_learning;

  /* Facts the member asked the assistant to remember. */
  select coalesce(jsonb_agg(jsonb_build_object('key', m.key, 'value', left(m.value, 300))), '[]'::jsonb)
    into v_memory
  from (
    select am.key, am.value
    from public.ai_memory am
    where am.user_id = p_user
    order by am.created_at desc
    limit 20
  ) m;

  return jsonb_strip_nulls(jsonb_build_object(
    'generated_at', now(),
    'profile', coalesce(v_profile, '{}'::jsonb),
    'plan', coalesce(v_plan, jsonb_build_object('plan_key', 'free')),
    'businesses', coalesce(v_businesses, '[]'::jsonb),
    'network', coalesce(v_network, '{}'::jsonb),
    'inbox', coalesce(v_inbox, '{}'::jsonb),
    'content', coalesce(v_content, '{}'::jsonb),
    'behaviour', coalesce(v_behaviour, '{}'::jsonb),
    'learning', coalesce(v_learning, '{}'::jsonb),
    'remembered', coalesce(v_memory, '[]'::jsonb)
  ));
end;
$$;

comment on function public.ai_member_context(uuid) is
  'Service-role only: the member''s own data, assembled for Unik AI grounding. No message bodies.';

revoke all on function public.ai_member_context(uuid) from public;
revoke all on function public.ai_member_context(uuid) from anon, authenticated;
grant execute on function public.ai_member_context(uuid) to service_role;
