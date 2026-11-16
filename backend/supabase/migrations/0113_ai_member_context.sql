-- ============================================================================
--  0113_ai_member_context.sql
--  The facts Unik AI is allowed to know about the member asking the question.
--
--  Until now the assistant was a bare LLM: the gateway sent a generic system
--  prompt and the member's message, and nothing else. It had no idea who was
--  asking, what they sell, who they trade with or what they had already done
--  this week — so every answer was plausible-sounding generic advice, and the
--  client papered over that with hard-coded sample replies containing invented
--  numbers. This function is the other half: one call that returns this
--  member's real numbers, so answers can cite what is actually in the account.
--
--  Nothing here is model training. No weights are updated and no member data
--  leaves the account it belongs to. What happens is retrieval: the assistant
--  is handed a scoped, current snapshot at question time, and is told to answer
--  from it. That is what makes "2 open RFQs match your catalogue" a fact rather
--  than a sentence that sounds like one.
--
--  PRIVACY, deliberately:
--    * Everything is scoped to p_user — their own rows, their own businesses,
--      and public/open marketplace rows anyone could already search.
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
  v_catalogue    jsonb;
  v_my_rfqs      jsonb;
  v_matches      jsonb;
  v_quotes       jsonb;
  v_enquiries    jsonb;
  v_network      jsonb;
  v_inbox        jsonb;
  v_content      jsonb;
  v_behaviour    jsonb;
  v_learning     jsonb;
  v_memory       jsonb;
  v_cats         text[];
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

  /* ---- Businesses they own or work in ----------------------------------- */
  select coalesce(jsonb_agg(to_jsonb(b) order by b.name), '[]'::jsonb),
         coalesce(array_agg(b.id), '{}')
    into v_businesses, v_biz_ids
  from (
    select distinct on (bz.id)
           bz.id, bz.name, bz.category, bz.industry, bz.business_type,
           bz.city, bz.district, bz.gst, bz.msme, bz.exporter, bz.verified,
           bz.trust_score, bz.health_score, bz.rating, bz.review_count,
           bz.follower_count, bz.years, bz.plan_key, bz.published,
           coalesce(bm.role::text, case when bz.owner_id = p_user then 'owner' end) as my_role
    from public.businesses bz
    left join public.business_members bm
           on bm.business_id = bz.id and bm.user_id = p_user and bm.status = 'active'
    where bz.deleted_at is null
      and (bz.owner_id = p_user or bm.user_id = p_user)
  ) b;

  /* ---- Catalogue -------------------------------------------------------- */
  select jsonb_build_object(
           'total', count(*),
           'active', count(*) filter (where p.active),
           'with_price', count(*) filter (where p.price is not null),
           'items', coalesce(
             (select jsonb_agg(to_jsonb(i))
                from (
                  select p2.title, p2.kind, p2.price, p2.currency, p2.unit,
                         p2.moq, p2.city, p2.rating, p2.active
                  from public.products p2
                  where p2.business_id = any(v_biz_ids)
                    and p2.deleted_at is null
                  order by p2.updated_at desc nulls last
                  limit 25
                ) i), '[]'::jsonb)
         )
    into v_catalogue
  from public.products p
  where p.business_id = any(v_biz_ids) and p.deleted_at is null;

  /* Their own words, used to find matching demand below. */
  select array_agg(distinct lower(btrim(w)))
    into v_cats
  from (
    select unnest(string_to_array(coalesce(b->>'category', '') || ' ' || coalesce(b->>'industry', ''), ' ')) as w
    from jsonb_array_elements(v_businesses) b
    union
    select unnest(string_to_array(coalesce(i->>'title', ''), ' '))
    from jsonb_array_elements(coalesce(v_catalogue->'items', '[]'::jsonb)) i
  ) t
  where length(btrim(w)) > 3;

  /* ---- RFQs they posted ------------------------------------------------- */
  select jsonb_build_object(
           'open', count(*) filter (where r.status = 'open'),
           'in_progress', count(*) filter (where r.status = 'in_progress'),
           'awarded', count(*) filter (where r.status = 'awarded'),
           'completed', count(*) filter (where r.status = 'completed'),
           'recent', coalesce(
             (select jsonb_agg(to_jsonb(x))
                from (
                  select r2.title, r2.category, r2.city, r2.quantity, r2.budget,
                         r2.status::text, r2.quote_count, r2.closes_at, r2.created_at
                  from public.rfqs r2
                  where r2.buyer_id = p_user and r2.deleted_at is null
                  order by r2.created_at desc
                  limit 10
                ) x), '[]'::jsonb)
         )
    into v_my_rfqs
  from public.rfqs r
  where r.buyer_id = p_user and r.deleted_at is null;

  /* ---- Open demand that matches what they sell --------------------------
     The claim "N open RFQs match your catalogue" has to be countable, so it is
     counted here: open RFQs from other buyers whose category or title overlaps
     a word from their own categories or product titles. */
  select jsonb_build_object(
           'count', count(*),
           'items', coalesce(jsonb_agg(to_jsonb(m) order by m.created_at desc), '[]'::jsonb)
         )
    into v_matches
  from (
    select r.title, r.category, r.city, r.quantity, r.budget,
           r.quote_count, r.closes_at, r.created_at
    from public.rfqs r
    where r.status = 'open'
      and r.deleted_at is null
      and r.buyer_id <> p_user
      and coalesce(r.admin_status, 'approved') <> 'rejected'
      and (r.closes_at is null or r.closes_at > now())
      and v_cats is not null
      and exists (
        select 1 from unnest(v_cats) c
        where lower(coalesce(r.category, '')) like '%' || c || '%'
           or lower(coalesce(r.title, '')) like '%' || c || '%'
      )
    order by r.created_at desc
    limit 10
  ) m;

  /* ---- Quotes in both directions ---------------------------------------- */
  select jsonb_build_object(
           'sent_total', count(*) filter (where q.from_user_id = p_user),
           'sent_accepted', count(*) filter (where q.from_user_id = p_user and q.status = 'accepted'),
           'sent_declined', count(*) filter (where q.from_user_id = p_user and q.status = 'declined'),
           'sent_open', count(*) filter (where q.from_user_id = p_user and q.status = 'sent'),
           'received_total', count(*) filter (where q.to_user_id = p_user),
           'received_open', count(*) filter (where q.to_user_id = p_user and q.status = 'sent')
         )
    into v_quotes
  from public.quotes q
  where (q.from_user_id = p_user or q.to_user_id = p_user)
    and q.deleted_at is null;

  /* ---- Product enquiries ------------------------------------------------ */
  select jsonb_build_object(
           'received_total', count(*) filter (where e.business_id = any(v_biz_ids)),
           'received_new', count(*) filter (where e.business_id = any(v_biz_ids) and e.status = 'new'),
           'received_7d', count(*) filter (where e.business_id = any(v_biz_ids) and e.created_at > now() - interval '7 days'),
           'sent_total', count(*) filter (where e.from_user_id = p_user)
         )
    into v_enquiries
  from public.product_enquiries e
  where e.business_id = any(v_biz_ids) or e.from_user_id = p_user;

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
    'catalogue', coalesce(v_catalogue, '{}'::jsonb),
    'my_rfqs', coalesce(v_my_rfqs, '{}'::jsonb),
    'matching_open_rfqs', coalesce(v_matches, '{}'::jsonb),
    'quotes', coalesce(v_quotes, '{}'::jsonb),
    'enquiries', coalesce(v_enquiries, '{}'::jsonb),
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
