-- ============================================================================
--  0109_entitlement_coverage.sql — every creatable thing gets a flag.
--
--  0108 gated the six headline actions (post, RFQ, product, event, business,
--  quote). This closes the gaps that audit left behind:
--
--   · Post types were one bucket. `social.posts` counts a poll and a text update
--     the same way, so there was no way to say "Free can post updates but not
--     polls". Each post kind is now its own flag, checked alongside the count.
--     Requirements are deliberately NOT in this set — `rfq.create` already owns
--     that action, and two flags on one insert would double-charge it.
--
--   · Media in a post was ungated entirely: video costs far more to store and
--     serve than an image, and there was no lever to price that.
--
--   · `social.images_per_post` has existed since 0052 and never did anything.
--     It is a per-post cap, not an allowance, so it needs its own check rather
--     than consume_entitlement's period counter.
--
--   · Comments, reviews, communities, connections, direct messages and business
--     enquiries had no feature key at all — a plan could not describe them.
--
--  Two free-tier corrections, on the same reasoning as messaging in 0108:
--  business enquiries stay open on Free, because buyers reaching sellers is how
--  the marketplace produces the leads paying members are here for. Blocking that
--  charges the seller for the buyer's plan.
-- ============================================================================

/* ---- 1. Post types ------------------------------------------------------- */

insert into public.platform_features (feature_key, name, description, category, is_metered, limit_unit, sort_order) values
  ('post.update',      'Text & media updates', 'Ordinary feed posts',                     'post types', false, null, 30),
  ('post.question',    'Questions',            'Ask the network a question',              'post types', false, null, 31),
  ('post.achievement', 'Achievements',         'Milestone and celebration posts',         'post types', false, null, 32),
  ('post.poll',        'Polls',                'Multi-option polls with live results',    'post types', false, null, 33)
on conflict (feature_key) do nothing;

/* ---- 2. Media inside a post ---------------------------------------------- */

insert into public.platform_features (feature_key, name, description, category, is_metered, limit_unit, sort_order) values
  ('post.media.image', 'Photos in posts',    'Attach images to a post',           'post media', false, null, 34),
  ('post.media.video', 'Video in posts',     'Attach video — the costliest media', 'post media', false, null, 35),
  ('post.media.doc',   'Documents in posts', 'Attach PDFs and documents',          'post media', false, null, 36)
on conflict (feature_key) do nothing;

/* ---- 3. Social surfaces that had no flag --------------------------------- */

insert into public.platform_features (feature_key, name, description, category, is_metered, limit_unit, sort_order) values
  ('comments.create',    'Comment on posts',   'Reply to posts and threads',           'social',    false, null,    37),
  ('reviews.create',     'Write reviews',      'Review a business, product or course', 'social',    false, null,    38),
  ('communities.create', 'Create communities', 'Start a community or city club',       'community', true,  'count', 39)
on conflict (feature_key) do nothing;

/* ---- 4. Plan matrix ------------------------------------------------------
   Free posts, asks and celebrates with photos; polls, video and documents are
   where Pro starts. Everything is staff-editable the moment this lands.
------------------------------------------------------------------------- */

insert into public.plan_entitlements (plan_key, feature_key, enabled, limit_value, limit_unit) values
  -- FREE
  ('free', 'post.update',       true,  null, null),
  ('free', 'post.question',     true,  null, null),
  ('free', 'post.achievement',  true,  null, null),
  ('free', 'post.poll',         false, null, null),
  ('free', 'post.media.image',  true,  null, null),
  ('free', 'post.media.video',  false, null, null),
  ('free', 'post.media.doc',    false, null, null),
  ('free', 'comments.create',   true,  null, null),
  ('free', 'reviews.create',    true,  null, null),
  ('free', 'communities.create', false, 0,   'count'),
  -- PRO
  ('pro', 'post.update',        true,  null, null),
  ('pro', 'post.question',      true,  null, null),
  ('pro', 'post.achievement',   true,  null, null),
  ('pro', 'post.poll',          true,  null, null),
  ('pro', 'post.media.image',   true,  null, null),
  ('pro', 'post.media.video',   true,  null, null),
  ('pro', 'post.media.doc',     true,  null, null),
  ('pro', 'comments.create',    true,  null, null),
  ('pro', 'reviews.create',     true,  null, null),
  ('pro', 'communities.create', true,  3,    'count'),
  -- MAX
  ('max', 'post.update',        true,  null, null),
  ('max', 'post.question',      true,  null, null),
  ('max', 'post.achievement',   true,  null, null),
  ('max', 'post.poll',          true,  null, null),
  ('max', 'post.media.image',   true,  null, null),
  ('max', 'post.media.video',   true,  null, null),
  ('max', 'post.media.doc',     true,  null, null),
  ('max', 'comments.create',    true,  null, null),
  ('max', 'reviews.create',     true,  null, null),
  ('max', 'communities.create', true,  -1,   'count')
on conflict (plan_key, feature_key) do nothing;

-- Buyers must be able to reach sellers regardless of plan — the enquiry is the
-- product a paying seller is buying.
update public.plan_entitlements
   set enabled = true, updated_at = now()
 where plan_key = 'free' and feature_key = 'business.enquiries';

/* ---- 5. Live count for communities --------------------------------------
   Rebuilt rather than replaced: `count` features are derived from the owning
   table so deleting frees the slot, and this adds the third case.
------------------------------------------------------------------------- */

create or replace function public.entitlement_live_count(p_user_id uuid, p_feature text)
returns bigint
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_n bigint;
begin
  if p_user_id is null then return 0; end if;

  case p_feature
    when 'business.catalogue' then
      select count(*) into v_n
        from public.products p
        join public.businesses b on b.id = p.business_id
       where b.owner_id = p_user_id and p.deleted_at is null;
    when 'business.profiles' then
      select count(*) into v_n
        from public.businesses where owner_id = p_user_id;
    when 'communities.create' then
      select count(*) into v_n
        from public.communities where owner_id = p_user_id and deleted_at is null;
    else
      return null;   -- not a live-counted feature
  end case;

  return coalesce(v_n, 0);
end;
$$;

/* ---- 6. Posts: the kind now matters --------------------------------------
   Both charges apply to one insert: the monthly `social.posts` allowance, and
   the on/off flag for that specific kind. `requirement` is skipped because
   rfq.create already metered it in the rfqs trigger — charging here too would
   deduct twice for a single user action.
------------------------------------------------------------------------- */

create or replace function public.tg_entitle_post()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind::text <> 'requirement' then
    perform public.consume_entitlement('post.' || new.kind::text, 0, new.author_id);
  end if;
  perform public.consume_entitlement('social.posts', 1, new.author_id);
  return new;
end; $$;

/* ---- 7. Post media: type gate + the per-post image cap -------------------
   `social.images_per_post` is a ceiling on one post, not an allowance that
   drains over a month, so consume_entitlement's counter is the wrong tool —
   this counts the rows already attached to THIS post instead.
------------------------------------------------------------------------- */

create or replace function public.tg_entitle_post_media()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_author uuid;
  v_ent    jsonb;
  v_limit  bigint;
  v_have   bigint;
  v_mode   text := public.entitlement_mode();
begin
  -- Off means off: skip the extra reads entirely on a per-attachment hot path.
  if v_mode = 'off' then return new; end if;

  select author_id into v_author from public.posts where id = new.post_id;
  if v_author is null then return new; end if;

  -- amount 0: a boolean gate, nothing to deduct.
  perform public.consume_entitlement('post.media.' || new.kind::text, 0, v_author);

  if new.kind::text = 'image' then
    v_ent := public.effective_entitlement(v_author, 'social.images_per_post');
    v_limit := nullif(v_ent->>'limit', '')::bigint;
    if v_limit is not null and v_limit >= 0 then
      select count(*) into v_have from public.post_media
       where post_id = new.post_id and kind = 'image';
      if v_have >= v_limit then
        insert into public.entitlement_denials
          (user_id, feature_key, plan_key, limit_value, used_value, amount, mode, enforced)
        values (v_author, 'social.images_per_post', v_ent->>'plan', v_limit, v_have, 1,
                v_mode, v_mode = 'hard');
        if v_mode = 'hard' then
          raise exception using
            errcode = '42501',
            message = format('The %s plan allows %s images per post.', v_ent->>'plan', v_limit),
            detail  = (v_ent || jsonb_build_object('reason', 'limit_reached', 'used', v_have))::text,
            hint    = 'upgrade_required';
        end if;
      end if;
    end if;
  end if;

  return new;
end; $$;

/* ---- 8. The remaining creatable things ----------------------------------- */

create or replace function public.tg_entitle_connection()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.consume_entitlement('network.connections', 1, new.requester_id);
  return new;
end; $$;

create or replace function public.tg_entitle_message()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.consume_entitlement('messages.direct', 0, new.sender_id);
  return new;
end; $$;

create or replace function public.tg_entitle_comment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.consume_entitlement('comments.create', 0, new.author_id);
  return new;
end; $$;

create or replace function public.tg_entitle_review()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.consume_entitlement('reviews.create', 0, new.author_id);
  return new;
end; $$;

create or replace function public.tg_entitle_community()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.consume_entitlement('communities.create', 1, new.owner_id);
  return new;
end; $$;

create or replace function public.tg_entitle_enquiry()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.consume_entitlement('business.enquiries', 0, new.from_user_id);
  return new;
end; $$;

drop trigger if exists trg_entitle_post_media on public.post_media;
create trigger trg_entitle_post_media before insert on public.post_media
  for each row execute function public.tg_entitle_post_media();

drop trigger if exists trg_entitle_connection on public.connections;
create trigger trg_entitle_connection before insert on public.connections
  for each row execute function public.tg_entitle_connection();

drop trigger if exists trg_entitle_message on public.messages;
create trigger trg_entitle_message before insert on public.messages
  for each row execute function public.tg_entitle_message();

drop trigger if exists trg_entitle_comment on public.comments;
create trigger trg_entitle_comment before insert on public.comments
  for each row execute function public.tg_entitle_comment();

drop trigger if exists trg_entitle_review on public.reviews;
create trigger trg_entitle_review before insert on public.reviews
  for each row execute function public.tg_entitle_review();

drop trigger if exists trg_entitle_community on public.communities;
create trigger trg_entitle_community before insert on public.communities
  for each row execute function public.tg_entitle_community();

drop trigger if exists trg_entitle_enquiry on public.product_enquiries;
create trigger trg_entitle_enquiry before insert on public.product_enquiries
  for each row execute function public.tg_entitle_enquiry();

/* ---- 9. Backfill this period's connection usage --------------------------
   Same reason as 0108's backfill: without it every account looks like it has
   its full monthly allowance, and warn mode under-reports on day one.
------------------------------------------------------------------------- */

insert into public.subscription_usage (user_id, feature_key, period_start, period_end, usage_count)
select c.requester_id, 'network.connections', date_trunc('month', now()), date_trunc('month', now()) + interval '1 month', count(*)
  from public.connections c
 where c.requester_id is not null
   and c.created_at >= date_trunc('month', now())
 group by c.requester_id
on conflict (user_id, feature_key, period_start) do update
  set usage_count = excluded.usage_count, updated_at = now();

/* ---- 10. Storage accounting ---------------------------------------------
   `storage.bytes` is metered in the storage edge function, which is the only
   place that knows a file's size.

   First, a correctness fix carried over from 0108: entitlement_period() gave
   every unit a calendar month, which is right for an allowance ("100 posts a
   month") and wrong for a balance. Storage is a balance — 5 GB is 5 GB, not
   5 GB per month — so a monthly period would have silently wiped every
   account's usage on the 1st and handed out unlimited space in instalments.
   Byte-metered features get an unbounded period instead.
------------------------------------------------------------------------- */

create or replace function public.entitlement_period(p_unit text)
returns table (period_start timestamptz, period_end timestamptz)
language sql
stable
as $$
  select
    case when p_unit = 'bytes' then timestamptz 'epoch'
         else date_trunc('month', now()) end,
    case when p_unit = 'bytes' then timestamptz '9999-12-31 00:00:00+00'
         else date_trunc('month', now()) + interval '1 month' end;
$$;

/* Give bytes back when a file is deleted. Floored at zero so a double-release
   or a miscounted legacy object can never drive the balance negative and hand
   out free space. */
create or replace function public.release_entitlement(
  p_feature text,
  p_amount  bigint,
  p_user_id uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_unit text;
  v_ps   timestamptz;
  v_pe   timestamptz;
begin
  if p_user_id is null or coalesce(p_amount, 0) <= 0 then return; end if;
  select limit_unit into v_unit from public.platform_features where feature_key = p_feature;
  if v_unit is null then return; end if;

  select period_start, period_end into v_ps, v_pe from public.entitlement_period(v_unit);
  update public.subscription_usage
     set usage_bytes = case when v_unit = 'bytes' then greatest(0, usage_bytes - p_amount) else usage_bytes end,
         usage_count = case when v_unit = 'bytes' then usage_count else greatest(0, usage_count - p_amount) end,
         updated_at  = now()
   where user_id = p_user_id and feature_key = p_feature and period_start = v_ps;
end;
$$;

revoke all on function public.release_entitlement(text, bigint, uuid) from public, anon;
grant execute on function public.release_entitlement(text, bigint, uuid) to service_role;

create or replace function public.storage_allowance(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'total',    public.effective_entitlement(p_user_id, 'storage.bytes'),
    'per_file', public.effective_entitlement(p_user_id, 'upload.max_bytes'),
    'mode',     public.entitlement_mode()
  );
$$;

grant execute on function public.storage_allowance(uuid) to authenticated, service_role;
