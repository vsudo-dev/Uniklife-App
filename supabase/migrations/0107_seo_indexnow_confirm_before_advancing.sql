-- Only mark URLs as announced once IndexNow has actually accepted them.
--
-- 0105 advanced each section's watermark in the same transaction that issued the request.
-- pg_net is asynchronous — net.http_post queues the call and returns an id immediately, so
-- at that moment nothing is known about whether the submission succeeded. The watermark
-- was therefore recording "we tried", while claiming to record "they know".
--
-- This is not theoretical. The first scheduled run submitted 26 URLs at 17:00:01 while
-- /indexnow-key.txt was still 404ing, because the SEO settings row was unreadable to the
-- anonymous role. IndexNow answered 202 — accepted, key validation pending — then dropped
-- the batch when it could not verify ownership. The watermark had already moved past all
-- 26, so those URLs would never have been submitted again. Silent, permanent, and exactly
-- the loss the watermark exists to prevent.
--
-- Now a run has two phases: settle the previous attempt against its recorded response,
-- then submit the next batch. A rejected or lost submission leaves the watermark where it
-- was, so the same URLs go out again on the next run.

/* --------------------- what is in flight, and since when -------------------- */

alter table public.seo_index_state
  add column if not exists pending_seen       timestamptz,
  add column if not exists pending_request_id bigint;

comment on column public.seo_index_state.pending_seen is
  'Watermark this section will advance to, once the submission carrying it is confirmed.';
comment on column public.seo_index_state.pending_request_id is
  'pg_net request id to settle against on the next run. Null when nothing is in flight.';

/* ------------------------------ the ping ---------------------------------- */

create or replace function public.seo_ping_indexnow()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_site    text;
  v_host    text;
  v_key     text;
  v_allow   boolean;
  v_urls    text[];
  v_count   integer;
  v_req_id  bigint;
  v_status  integer;
  v_settled jsonb := '[]'::jsonb;
  r         record;
begin
  select coalesce(nullif(value->>'siteUrl',''), 'https://unikbiz.com'),
         coalesce((value->>'allowIndexing')::boolean, true),
         nullif(value->>'indexNowKey','')
    into v_site, v_allow, v_key
    from public.system_settings where key = 'seo';

  v_site := rtrim(coalesce(v_site,'https://unikbiz.com'), '/');
  v_allow := coalesce(v_allow, true);
  v_host := regexp_replace(v_site, '^https?://', '');

  if not v_allow then
    return jsonb_build_object('ok', false, 'skipped', 'indexing disabled');
  end if;
  if v_key is null then
    return jsonb_build_object('ok', false, 'skipped', 'no IndexNow key configured');
  end if;

  /* ---- phase 1: settle whatever the last run put in flight ---- */

  for r in select * from public.seo_index_state where pending_request_id is not null
  loop
    select status_code into v_status
      from net._http_response where id = r.pending_request_id;

    if found and v_status between 200 and 299 then
      -- Accepted. 202 means "received, key validation pending", which is as much
      -- confirmation as IndexNow offers; the key file is verified separately by the
      -- deploy check. Advancing here is the strongest signal available.
      update public.seo_index_state
         set last_seen = greatest(last_seen, r.pending_seen),
             last_status = v_status,
             last_error = null,
             pending_seen = null,
             pending_request_id = null
       where section = r.section;
      v_settled := v_settled || jsonb_build_object('section', r.section, 'status', v_status);

    elsif found then
      -- Refused. Leave last_seen alone so this section's URLs are collected again.
      update public.seo_index_state
         set last_status = v_status,
             last_error = 'IndexNow refused the submission',
             pending_seen = null,
             pending_request_id = null
       where section = r.section;
      v_settled := v_settled || jsonb_build_object('section', r.section, 'status', v_status);

    elsif r.last_run_at < now() - interval '30 minutes' then
      -- No response row and long past due. pg_net prunes responses after a few hours, so
      -- an unresolved request this old is gone rather than slow. Retry it — resubmitting
      -- a URL to IndexNow is harmless, losing one is not.
      update public.seo_index_state
         set last_error = 'no response recorded; will retry',
             pending_seen = null,
             pending_request_id = null
       where section = r.section;
    else
      -- Still genuinely in flight. Do not submit again on top of it.
      return jsonb_build_object('ok', true, 'skipped', 'previous submission still in flight');
    end if;
  end loop;

  /* ---- phase 2: collect and submit ---- */

  -- Collected once into a temp table rather than by calling the collector twice. Two calls
  -- can see different rows: anything published between them would have its timestamp
  -- folded into the watermark without ever being submitted.
  create temp table _seo_batch on commit drop as
    select * from public.seo_changed_urls(5000);

  select array_agg(distinct url), count(*) into v_urls, v_count from _seo_batch;

  if v_count is null or v_count = 0 then
    update public.seo_index_state set last_run_at = now();
    return jsonb_build_object('ok', true, 'submitted', 0, 'settled', v_settled);
  end if;

  select net.http_post(
      url := 'https://api.indexnow.org/indexnow',
      headers := jsonb_build_object('content-type', 'application/json'),
      body := jsonb_build_object(
        'host', v_host,
        'key', v_key,
        'keyLocation', v_site || '/indexnow-key.txt',
        'urlList', to_jsonb(v_urls)
      )
    ) into v_req_id;

  -- Record where each section *would* move to. Nothing advances until the next run reads
  -- the response for this request id.
  for r in select section, max(changed_at) as newest from _seo_batch group by section
  loop
    insert into public.seo_index_state (section, last_seen, last_run_at, last_count,
                                        pending_seen, pending_request_id)
    values (r.section, now() - interval '7 days', now(), v_count, r.newest, v_req_id)
    on conflict (section) do update
      set last_run_at = now(),
          last_count = excluded.last_count,
          pending_seen = excluded.pending_seen,
          pending_request_id = excluded.pending_request_id;
  end loop;

  return jsonb_build_object('ok', true, 'submitted', v_count,
                            'request_id', v_req_id, 'settled', v_settled);
end;
$$;

revoke all on function public.seo_ping_indexnow() from public, anon, authenticated;
grant execute on function public.seo_ping_indexnow() to service_role;

/* ------------------------- resubmit the lost batch ------------------------- */

-- The 26 URLs from the 17:00 run were submitted against a key file that did not resolve,
-- so IndexNow discarded them. Clearing the state resets every section to the default
-- seven-day lookback and the next run re-announces them, this time verifiably.
delete from public.seo_index_state;
