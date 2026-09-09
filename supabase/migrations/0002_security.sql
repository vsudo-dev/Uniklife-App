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
