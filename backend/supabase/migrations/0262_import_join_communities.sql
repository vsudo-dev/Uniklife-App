-- 0262_import_join_communities.sql
--
-- The import's `communities` column: join a member to any existing community
-- by name or slug — beyond the one official district community the
-- `district` column already handles (e.g. "Hyderabad Hub").
--
-- Only inserts the membership. The existing community_members triggers do the
-- rest: trg_community_member_chat adds them to the community's chat group
-- (join_source 'community', so no "X joined" note floods it) and
-- trg_community_member_count recounts member_count.
--
-- Matching mirrors add_member_to_conversations_by_name: case-insensitive,
-- whitespace collapsed, and an en dash treated as a hyphen, so
-- "Medchal-Malkajgiri" typed on a keyboard matches "Medchal–Malkajgiri".
-- Names that match nothing are RETURNED, not raised: a typo in one cell must
-- not fail the whole row, but it must be visible to the admin.
--
-- Service role only (admin-import). A member calling it could join anyone to
-- anything, so anon and authenticated are revoked by name — `from public`
-- alone does not cover them on Supabase.

begin;

create or replace function public.import_join_communities(p_user uuid, p_names text[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name    text;
  v_key     text;
  v_id      uuid;
  v_joined  int := 0;
  v_missing text[] := '{}';
begin
  if p_user is null or p_names is null then
    return jsonb_build_object('joined', 0, 'unmatched', '[]'::jsonb);
  end if;

  foreach v_name in array p_names loop
    v_key := lower(regexp_replace(replace(btrim(coalesce(v_name, '')), '–', '-'), '\s+', ' ', 'g'));
    continue when v_key = '';

    select c.id into v_id
      from public.communities c
     where c.deleted_at is null
       and (lower(regexp_replace(replace(btrim(c.name), '–', '-'), '\s+', ' ', 'g')) = v_key
            or lower(c.slug) = v_key)
     order by c.verified desc nulls last, c.created_at
     limit 1;

    if v_id is null then
      v_missing := v_missing || btrim(v_name);
      continue;
    end if;

    insert into public.community_members (community_id, user_id, role)
    values (v_id, p_user, 'member')
    on conflict (community_id, user_id) do nothing;
    if found then v_joined := v_joined + 1; end if;
  end loop;

  return jsonb_build_object('joined', v_joined, 'unmatched', to_jsonb(v_missing));
end;
$$;

revoke all on function public.import_join_communities(uuid, text[]) from public, anon, authenticated;
grant execute on function public.import_join_communities(uuid, text[]) to service_role;

comment on function public.import_join_communities(uuid, text[]) is
  'Bulk import: join a member to communities by name or slug; returns {joined, unmatched}. Chat group and member_count follow via the community_members triggers. Service role only. See migration 0262.';

commit;
