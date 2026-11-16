-- 0057: Database performance hardening
--
-- 1. Missing indexes for columns the app actually filters/joins/orders on
--    (grounded in a live audit: pg_constraint FKs without covering indexes,
--    cross-referenced against every .from()/.eq()/.order() in src/).
-- 2. is_platform_staff(): the OR across user_id / invited_email defeated both
--    partial indexes and forced a seq scan per call (355k+ seq scans observed).
--    Split into two indexed EXISTS probes.
-- 3. SECURITY FIX — product_enquiries policies contained a tautology
--    (m.business_id = m.business_id), letting any member of ANY business read
--    and update every enquiry on the platform. Correlated properly now.
-- 4. Wrap bare auth.uid() / is_platform_staff() / is_platform_admin() calls in
--    ALL public RLS policies as (select ...) so Postgres evaluates them once
--    per statement (InitPlan) instead of once per row.

-- ---------------------------------------------------------------------------
-- 1. Indexes (only for columns with observed query patterns)
-- ---------------------------------------------------------------------------

-- Feed / content
create index if not exists post_media_post_idx        on public.post_media (post_id);
create index if not exists comments_author_idx        on public.comments (author_id);
create index if not exists comments_parent_idx        on public.comments (parent_id) where parent_id is not null;
create index if not exists shares_post_idx            on public.shares (post_id);
create index if not exists shares_user_idx            on public.shares (user_id);
create index if not exists reactions_user_idx         on public.reactions (user_id);
create index if not exists posts_rfq_idx              on public.posts (rfq_id) where rfq_id is not null;
create index if not exists poll_votes_user_idx        on public.poll_votes (user_id);
create index if not exists poll_votes_option_idx      on public.poll_votes (option_id);

-- Social graph
create index if not exists connections_addressee_idx  on public.connections (addressee_id, state);
create index if not exists follows_following_idx      on public.follows (following_id);
create index if not exists business_followers_user_idx on public.business_followers (user_id);

-- Messaging / notifications
create index if not exists messages_sender_idx        on public.messages (sender_id);
create index if not exists notifications_actor_idx    on public.notifications (actor_id) where actor_id is not null;

-- Communities
create index if not exists community_channels_comm_idx  on public.community_channels (community_id, position);
create index if not exists community_members_user_idx   on public.community_members (user_id);
create index if not exists discussions_comm_idx         on public.discussions (community_id, created_at desc);
create index if not exists discussion_replies_disc_idx  on public.discussion_replies (discussion_id, created_at);
create index if not exists community_jobs_comm_idx      on public.community_jobs (community_id);
create index if not exists community_resources_comm_idx on public.community_resources (community_id);
create index if not exists communities_owner_idx        on public.communities (owner_id) where owner_id is not null;

-- Marketplace / RFQ
create index if not exists product_media_product_idx    on public.product_media (product_id);
create index if not exists product_specs_product_idx    on public.product_specs (product_id);
create index if not exists product_enquiries_product_idx on public.product_enquiries (product_id) where product_id is not null;
create index if not exists product_enquiries_from_idx   on public.product_enquiries (from_user_id, created_at desc);
create index if not exists rfqs_buyer_idx               on public.rfqs (buyer_id, created_at desc);
create index if not exists quotes_from_biz_idx          on public.quotes (from_business_id) where from_business_id is not null;
create index if not exists reviews_author_idx           on public.reviews (author_id);
create index if not exists profiles_active_biz_idx      on public.profiles (active_business_id) where active_business_id is not null;

-- Events
create index if not exists events_host_idx              on public.events (host_id) where host_id is not null;
create index if not exists event_registrations_user_idx on public.event_registrations (user_id);

-- LMS
create index if not exists course_modules_course_idx  on public.course_modules (course_id, position);
create index if not exists lessons_module_idx         on public.lessons (module_id, position);
create index if not exists lesson_progress_lesson_idx on public.lesson_progress (lesson_id);
create index if not exists courses_author_idx         on public.courses (author_id) where author_id is not null;
create index if not exists xp_ledger_user_idx         on public.xp_ledger (user_id, created_at desc);

-- AI
create index if not exists ai_threads_user_idx   on public.ai_threads (user_id);
create index if not exists ai_messages_thread_idx on public.ai_messages (thread_id);

-- Billing / entitlements
create index if not exists coupon_redemptions_user_only_idx on public.coupon_redemptions (user_id);
create index if not exists comps_user_idx                   on public.complimentary_memberships (user_id) where user_id is not null;
create index if not exists plan_entitlements_feature_idx    on public.plan_entitlements (feature_key);
create index if not exists user_ent_overrides_feature_idx   on public.user_entitlement_overrides (feature_key);

-- Admin RBAC join columns
create index if not exists platform_role_perms_perm_idx  on public.platform_role_permissions (permission_id);
create index if not exists platform_group_items_perm_idx on public.platform_permission_group_items (permission_id);
create index if not exists platform_team_members_staff_idx on public.platform_team_members (staff_id);

-- ---------------------------------------------------------------------------
-- 2. is_platform_staff: two indexed probes instead of one OR'd seq scan.
--    platform_staff_user_status_idx covers the first; the lower(invited_email)
--    partial unique index covers the second.
-- ---------------------------------------------------------------------------
create or replace function public.is_platform_staff(uid uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = public
as $$
  select
    exists (
      select 1 from platform_staff s
      where s.user_id = uid and s.status = 'active'
    )
    or exists (
      select 1 from platform_staff s
      where s.user_id is null
        and s.status = 'active'
        and s.invited_email is not null
        and lower(s.invited_email) = lower(coalesce(
          (select email from profiles where id = uid),
          (select email from auth.users where id = uid)
        ))
    );
$$;

-- ---------------------------------------------------------------------------
-- 3. SECURITY FIX: product_enquiries policies — correlate business_members to
--    THIS enquiry's business (was m.business_id = m.business_id, always true).
--    Rebuilt with initplan-wrapped calls.
-- ---------------------------------------------------------------------------
drop policy if exists p_prod_enq_read on public.product_enquiries;
create policy p_prod_enq_read on public.product_enquiries
  for select to authenticated
  using (
    from_user_id = (select auth.uid())
    or (select public.is_platform_staff())
    or exists (
      select 1 from public.businesses b
      where b.id = product_enquiries.business_id
        and b.owner_id = (select auth.uid())
    )
    or exists (
      select 1 from public.business_members m
      where m.business_id = product_enquiries.business_id
        and m.user_id = (select auth.uid())
        and m.status = 'active'
    )
  );

drop policy if exists p_prod_enq_update on public.product_enquiries;
create policy p_prod_enq_update on public.product_enquiries
  for update to authenticated
  using (
    (select public.is_platform_staff())
    or exists (
      select 1 from public.businesses b
      where b.id = product_enquiries.business_id
        and b.owner_id = (select auth.uid())
    )
    or exists (
      select 1 from public.business_members m
      where m.business_id = product_enquiries.business_id
        and m.user_id = (select auth.uid())
        and m.status = 'active'
    )
  );

-- ---------------------------------------------------------------------------
-- 4. InitPlan wrap for every remaining public policy.
--    Replaces bare `auth.uid()`, `is_platform_staff()`, `is_platform_admin()`
--    with (select ...) so they evaluate once per statement, not per row.
--    Skips policies that already contain a wrapped call (idempotent), so the
--    hand-written policies above and re-runs are untouched. Row-dependent
--    helpers like is_business_admin(business_id, auth.uid()) keep the call but
--    still gain the wrapped uid argument.
-- ---------------------------------------------------------------------------
do $$
declare
  p record;
  new_qual  text;
  new_check text;
  wrap_txt  text;
begin
  for p in
    select schemaname, tablename, policyname, cmd, qual, with_check
    from pg_policies
    where schemaname = 'public'
  loop
    -- Already optimized (or hand-written wrapped): skip. Also skip any policy
    -- with schema-qualified calls — plain replace() would corrupt those.
    if coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')
       ~ 'SELECT (auth\.uid|(public\.)?is_platform_|has_platform_permission)|public\.(is_platform_|has_platform_|auth)' then
      continue;
    end if;

    new_qual  := p.qual;
    new_check := p.with_check;

    foreach wrap_txt in array array['auth.uid()', 'is_platform_staff()', 'is_platform_admin()'] loop
      if new_qual is not null then
        new_qual := replace(new_qual, wrap_txt, '(select ' || wrap_txt || ')');
      end if;
      if new_check is not null then
        new_check := replace(new_check, wrap_txt, '(select ' || wrap_txt || ')');
      end if;
    end loop;

    -- has_platform_permission('x') has a constant arg — wrap the whole call.
    -- [^()]* deliberately refuses nested parens (left unwrapped rather than mangled).
    if new_qual is not null then
      new_qual := regexp_replace(new_qual,
        'has_platform_permission\(([^()]*)\)', '(select has_platform_permission(\1))', 'g');
    end if;
    if new_check is not null then
      new_check := regexp_replace(new_check,
        'has_platform_permission\(([^()]*)\)', '(select has_platform_permission(\1))', 'g');
    end if;

    if new_qual is distinct from p.qual or new_check is distinct from p.with_check then
      execute format(
        'alter policy %I on %I.%I %s %s',
        p.policyname, p.schemaname, p.tablename,
        case when new_qual  is not null then format('using (%s)', new_qual) else '' end,
        case when new_check is not null then format('with check (%s)', new_check) else '' end
      );
    end if;
  end loop;
end $$;
