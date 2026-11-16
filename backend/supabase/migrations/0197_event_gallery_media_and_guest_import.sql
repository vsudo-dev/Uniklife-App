-- ============================================================================
--  0197_event_gallery_media_and_guest_import.sql
--
--  Event pages now carry mixed media (photos and videos) and a Luma-style
--  guest list. Two gaps blocked that:
--
--    1. Gallery JSON was documented as images only. The column is already
--       jsonb, so photos and videos share it — we just name the shape so
--       clients agree: {url, label?, kind: image|video, thumb?}.
--
--    2. Only the member themselves could INSERT an event_registrations row
--       (p_evreg_insert checks user_id = auth.uid()). An organiser importing
--       a guest list therefore had no legal write path. Hosts could already
--       DELETE (0092) but not add. This RPC is that write path.
--
--  p_event_going_preview is SECURITY DEFINER because p_evreg_select hides
--  other people's RSVPs. The page needs names and avatars, not emails, and
--  only for an event the caller is already allowed to see.
-- ============================================================================

comment on column public.events.gallery is
  'JSON array of {url, label?, kind: image|video, thumb?} — photos and videos the organiser adds so members can see what the event looks like.';

-- ── Public-ish guest faces ─────────────────────────────────────────────────

create or replace function public.p_event_going_preview(
  p_event_id uuid,
  p_limit int default 12
)
returns table (user_id uuid, name text, avatar_url text)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    coalesce(nullif(trim(p.name), ''), 'Member'),
    p.avatar_url
  from public.event_registrations r
  join public.profiles p on p.id = r.user_id
  join public.events e on e.id = r.event_id
  where r.event_id = p_event_id
    and r.status = 'going'
    and e.deleted_at is null
    and (
      e.admin_status in ('active', 'pending')
      or e.host_id = (select auth.uid())
      or public.is_platform_admin()
      or public.is_platform_staff()
    )
    and (
      public.audience_allows(e.audience_all, e.audience_levels, (select auth.uid()))
      or e.host_id = (select auth.uid())
      or public.is_platform_staff()
    )
  order by r.created_at desc
  limit greatest(1, least(coalesce(p_limit, 12), 24));
$$;

comment on function public.p_event_going_preview(uuid, int) is
  'Names and avatars of people going — no email. Only for an event the caller can already see.';

revoke all on function public.p_event_going_preview(uuid, int) from public, anon, authenticated;
grant execute on function public.p_event_going_preview(uuid, int) to anon, authenticated;

-- ── Organiser guest import ─────────────────────────────────────────────────
--
-- Keys are email, @handle or profile uuid. Unknown keys come back in
-- `missing` rather than creating accounts — this is a guest list, not the
-- user importer.

create or replace function public.p_import_event_guests(
  p_event_id uuid,
  p_keys text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
  v_added int := 0;
  v_already int := 0;
  v_missing text[] := '{}';
  v_key text;
  v_norm text;
  v_user uuid;
  v_n int;
  v_count int := 0;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in first');
  end if;

  if not exists (
    select 1 from public.events e
     where e.id = p_event_id
       and e.deleted_at is null
  ) then
    return jsonb_build_object('ok', false, 'error', 'Event not found');
  end if;

  if not (
    public.is_platform_admin()
    or public.is_platform_staff()
    or public.is_event_staff(p_event_id)
    or exists (
      select 1 from public.events e
       where e.id = p_event_id
         and e.host_id = v_uid
         and e.deleted_at is null
    )
  ) then
    return jsonb_build_object('ok', false, 'error', 'Not allowed to import guests for this event');
  end if;

  foreach v_key in array coalesce(p_keys, '{}') loop
    v_count := v_count + 1;
    if v_count > 500 then
      return jsonb_build_object(
        'ok', false,
        'error', 'Import 500 guests at a time.',
        'added', v_added,
        'already', v_already,
        'missing', to_jsonb(v_missing)
      );
    end if;

    v_norm := lower(btrim(v_key));
    v_norm := ltrim(v_norm, '@');
    if v_norm = '' then
      continue;
    end if;

    v_user := null;
    if v_norm ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select p.id into v_user from public.profiles p where p.id = v_norm::uuid;
    end if;

    if v_user is null then
      select p.id into v_user
        from public.profiles p
       where lower(p.email) = v_norm
          or lower(p.handle) = v_norm
       limit 1;
    end if;

    if v_user is null then
      v_missing := array_append(v_missing, btrim(v_key));
      continue;
    end if;

    insert into public.event_registrations (event_id, user_id, status)
    values (p_event_id, v_user, 'going')
    on conflict (event_id, user_id) do update
      set status = 'going'
    where public.event_registrations.status is distinct from 'going';

    get diagnostics v_n = row_count;
    if v_n > 0 then
      v_added := v_added + 1;
    else
      v_already := v_already + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'added', v_added,
    'already', v_already,
    'missing', to_jsonb(v_missing)
  );
end;
$$;

comment on function public.p_import_event_guests(uuid, text[]) is
  'Host/staff: register existing members as going, matched by email, handle or id. Does not create accounts.';

revoke all on function public.p_import_event_guests(uuid, text[]) from public, anon, authenticated;
grant execute on function public.p_import_event_guests(uuid, text[]) to authenticated;
